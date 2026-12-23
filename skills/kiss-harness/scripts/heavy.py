#!/usr/bin/env python3
"""One queue for the heavy tests of this computer.

  python3 -I heavy.py run [--facts FILE] -- COMMAND...   run COMMAND with its own output and exit code. With no other
                                                         heavy test it starts at once; else only when the free memory
                                                         covers its need, the running needs and 2 GB, and the load is
                                                         below the number of cores. A wait and the start each print one
                                                         line on stderr.
  python3 -I heavy.py --selftest

The need of a command is in FILE's `Heavy tests:` item, one "`command` <n> GB" per command: the first words of COMMAND
pick the entry. A command that is not there, and a need, memory or load that is not known, waits until no other heavy
test runs. The queue's files are in the user's cache folder (KISS_HEAVY_DIR names another) and hold numbers only.
KISS_HEAVY_FREE_GB and KISS_HEAVY_LOAD give the memory and the load in place of the computer's own (the tests).
"""
import json, os, re, shlex, signal, subprocess, sys, time

try:
    import fcntl
except ImportError:          # no file lock (Windows): no queue
    fcntl = None

SPARE_GB, POLL_S = 2, 0.5
INSIDE = "KISS_HEAVY_INSIDE"     # set for the command: a queue call inside it would wait for its own place


def cache_dir():
    base = os.path.expanduser("~/Library/Caches") if sys.platform == "darwin" else (
        os.environ.get("XDG_CACHE_HOME") or os.path.expanduser("~/.cache"))
    return os.environ.get("KISS_HEAVY_DIR") or os.path.join(base, "kiss-heavy")


def free_gb():
    """The memory a new program can use, in GB, or None when it is not known."""
    try:
        if "KISS_HEAVY_FREE_GB" in os.environ:
            return float(os.environ["KISS_HEAVY_FREE_GB"])
        if sys.platform == "darwin":            # "free" alone is a fraction of what can be used
            out = subprocess.run(["vm_stat"], capture_output=True, text=True, timeout=10).stdout
            pages = sum(int(re.search(k + r":\s+(\d+)", out)[1])
                        for k in ("Pages free", "Pages inactive", "Pages speculative", "Pages purgeable"))
            return pages * int(re.search(r"page size of (\d+)", out)[1]) / 2 ** 30
        with open("/proc/meminfo") as f:
            return int(re.search(r"^MemAvailable:\s+(\d+) kB", f.read(), re.M)[1]) / 2 ** 20
    except (OSError, ValueError, TypeError, subprocess.TimeoutExpired):
        return None


def load():
    try:
        if "KISS_HEAVY_LOAD" in os.environ:
            return float(os.environ["KISS_HEAVY_LOAD"])
        return os.getloadavg()[0]
    except (OSError, ValueError, AttributeError):
        return None


def item(lines, name):
    """The list item `name:` of a facts file as one string: up to a blank line, the next item or a heading."""
    out = None
    for l in lines:
        if out is None:
            out = l if re.match(r"\W*" + re.escape(name) + ":", l) else None
        elif not l.strip() or re.match(r"\s*(?:[-*+]\s|\d+[.)]\s|#)", l):
            break
        else:
            out += " " + l
    return " ".join((out or "").split())


def need_of(facts, command):
    """The GB the facts file gives command (the longest entry that is its first words), or None."""
    try:
        with open(facts) as f:
            text = item(f.readlines(), "Heavy tests")
    except (OSError, TypeError, ValueError):
        return None
    best, need = 0, None
    for entry, gb in re.findall(r"`([^`]+)`\s*:?\s*(\d+(?:\.\d+)?)\s*GB\b", text):
        try:
            words = shlex.split(entry)
        except ValueError:
            continue
        if len(words) > best and command[:len(words)] == words:
            best, need = len(words), float(gb)
    return need


def running(folder):
    """(the entries of the places that are held, a free place's open and locked file). Call under the gate."""
    held, mine, n = [], None, 0
    while True:
        path = os.path.join(folder, f"slot-{n}")
        if mine is not None and not os.path.exists(path):
            return held, mine
        f = open(path, "a+")
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            f.seek(0)
            try:
                held.append(dict(json.load(f)))
            except (ValueError, TypeError):
                held.append({})
            f.close()
        else:
            if mine is None:
                mine = f
            else:
                f.close()
        n += 1


def refusal(need, held):
    """Why a test with this need does not start beside the held ones, or "" when it does. No other test: it starts."""
    if not held:
        return ""
    needs = [h.get("need") for h in held]
    if need is None or None in needs:
        return "the memory need of " + ("this test" if need is None else "a running test") + " is not known"
    free, busy, cores = free_gb(), load(), os.cpu_count()
    if free is None or busy is None or not cores:
        return "the free memory or the load of this computer is not known"
    want = need + sum(needs) + SPARE_GB
    if free < want:
        return f"{free:.1f} GB free, {want:.1f} GB wanted"
    if busy >= cores:
        return f"load {busy:.1f} on {cores} cores"
    return ""


def take(entry):
    """Wait for a place and return its locked file; the place is free again when the file closes, also by a kill.
    None when this computer can hold no queue, after one line that says so."""
    folder = cache_dir()
    try:
        if fcntl is None:
            raise OSError("no file lock on this computer")
        os.makedirs(folder, exist_ok=True)
        gate = open(os.path.join(folder, "gate"), "a")
        said, t0 = False, time.time()
        with gate:
            # shortcut: no order among the waiting tests; add one when a test is seen to wait while later ones start
            while True:
                fcntl.flock(gate, fcntl.LOCK_EX)       # one test at a time looks and takes
                try:
                    held, mine = running(folder)
                    why = refusal(entry.get("need"), held)
                    if not why:
                        mine.truncate(0)
                        mine.write(json.dumps(entry))
                        mine.flush()
                    else:
                        mine.close()
                finally:
                    fcntl.flock(gate, fcntl.LOCK_UN)
                if not why:
                    after = f" after {time.time() - t0:.0f} s" if said else ""
                    say(f"starts{after}, {len(held)} other heavy test(s) running")
                    return mine
                if not said:
                    say(f"waits for {len(held)} heavy test(s): {why}")
                    said = True
                time.sleep(POLL_S)
    except OSError as e:
        say(f"no queue ({e.strerror or e}): starts at once")
        return None


def say(text):
    print("heavy: " + text, file=sys.stderr, flush=True)


def run(command, facts=None):
    place = None if os.environ.get(INSIDE) else take({"need": need_of(facts, command)})
    try:
        # the command does not get the place's file: a program it leaves behind must not hold the place
        child = subprocess.Popen(command, env=dict(os.environ, **{INSIDE: "1"}))
    except OSError as e:
        say(f"cannot start {command[0]}: {e.strerror or e}")
        return 127
    for name in ("SIGINT", "SIGTERM", "SIGHUP"):      # a stop of this call stops the command, then frees the place
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), lambda n, _: child.send_signal(n))
    code = child.wait()
    if place:
        place.close()
    return 128 - code if code < 0 else code


def selftest():
    import contextlib, io, tempfile, threading
    global fcntl
    assert item(["- Heavy tests: `a` 1 GB,\n", "  `b c` 2.5 GB\n", "- Merge: `d` 9 GB\n"], "Heavy tests") \
        == "- Heavy tests: `a` 1 GB, `b c` 2.5 GB"
    for name in (INSIDE, "KISS_HEAVY_FREE_GB", "KISS_HEAVY_LOAD"):     # this test may itself run through the queue
        os.environ.pop(name, None)
    if fcntl is None:
        return print("heavy selftest ok (no file lock: only the facts reader)")
    assert 0 < free_gb() < 10000 and load() >= 0, (free_gb(), load())
    started = []
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["KISS_HEAVY_DIR"] = os.path.join(tmp, "queue")
        job = os.path.join(tmp, "job.py")            # job.py NAME: write NAME.pid, run until NAME.go or NAME is gone
        with open(job, "w") as f:
            f.write("import os, sys, time\nd = os.path.dirname(__file__)\np = os.path.join(d, sys.argv[1])\n"
                    "open(p + '.tmp', 'w').write(str(os.getpid()))\nos.replace(p + '.tmp', p + '.pid')\n"
                    "t = time.time()\nwhile not os.path.exists(p + '.go') and time.time() - t < 60: time.sleep(0.05)\n")
        other = os.path.join(tmp, "other.py")
        facts = os.path.join(tmp, "project.md")
        with open(facts, "w") as f:
            f.write(f"- Heavy tests: `{shlex.join([sys.executable, job])}` 1 GB\n")
        assert need_of(facts, [sys.executable, job, "x"]) == 1 and need_of(facts, [sys.executable, other]) is None
        assert need_of(os.path.join(tmp, "none"), ["a"]) is None and need_of(None, ["a"]) is None

        def start(name, free="100", busy="0", script=job):
            env = dict(os.environ, KISS_HEAVY_FREE_GB=free, KISS_HEAVY_LOAD=busy)
            p = subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), "run", "--facts", facts, "--",
                                  sys.executable, script, name], env=env, stderr=open(os.path.join(tmp, name + ".err"), "w"))
            started.append((p, name))
            return p

        def has(name, ext=".pid"):
            return os.path.exists(os.path.join(tmp, name + ext))

        def until(test, limit=5):
            t = time.time()
            while not test():
                assert time.time() - t < limit, "not within %s s" % limit
                time.sleep(0.02)

        def err(name):
            with open(os.path.join(tmp, name + ".err")) as f:
                return f.read().splitlines()

        def end(*names):
            for name in names:
                open(os.path.join(tmp, name + ".go"), "w").close()
            for p, n in started:
                if n in names:
                    assert p.wait(10) == 0, (n, p.returncode, err(n))

        try:
            # alone: at once, also with little memory; its own output and exit code
            r = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "run", "--", sys.executable, "-c",
                                "print('out'); import sys; print('err', file=sys.stderr); sys.exit(3)"],
                               env=dict(os.environ, KISS_HEAVY_FREE_GB="0.1"), capture_output=True, text=True)
            assert r.returncode == 3 and r.stdout == "out\n", r
            assert r.stderr.splitlines() == ["heavy: starts, 0 other heavy test(s) running", "err"], r.stderr
            start("first", free="0")
            until(lambda: has("first"))
            # just below and at need 1 + running 1 + 2 GB
            start("low", free="3.99")
            until(lambda: err("low"))
            time.sleep(2 * POLL_S)
            assert not has("low") and err("low") == ["heavy: waits for 1 heavy test(s): 4.0 GB free, 4.0 GB wanted"], err("low")
            start("fits", free="4")
            until(lambda: has("fits"))
            assert err("fits") == ["heavy: starts, 1 other heavy test(s) running"], err("fits")
            end("fits")
            end("first")
            until(lambda: has("low"))              # alone now: it starts
            assert len(err("low")) == 2 and err("low")[1].startswith("heavy: starts after "), err("low")
            cores = str(os.cpu_count())
            for name, kw, why in (("loaded", {"busy": cores}, "load"), ("nomem", {"free": "x"}, "not known"),
                                  ("noload", {"busy": "x"}, "not known"), ("noneed", {"script": other}, "need of this test")):
                if name == "noneed":
                    open(other, "w").write(open(job).read())
                start(name, **kw)
                until(lambda: err(name))
                assert why in err(name)[0] and not has(name), (name, err(name))
                [p.kill() for p, n in started if n == name]
            start("below", busy=str(os.cpu_count() - 0.01))
            until(lambda: has("below"))
            end("below", "low")
            start("unlisted", script=other)        # a running test with no known need: nothing starts beside it
            until(lambda: has("unlisted"))
            start("after")
            until(lambda: err("after"))
            assert "a running test is not known" in err("after")[0], err("after")
            end("unlisted", "after")
            # two at the same moment, room for one beside the running one: exactly one starts. A slow look at the
            # memory holds both inside the check, where only the gate keeps them apart
            def slow():
                time.sleep(0.3)
                return 4.5           # one more needs 4, two more 5

            took, real = [], free_gb
            globals()["free_gb"] = slow
            os.environ["KISS_HEAVY_LOAD"] = "0"
            try:
                with contextlib.redirect_stderr(io.StringIO()):
                    held = take({"need": 1})
                    both = [threading.Thread(target=lambda: took.append(take({"need": 1})), daemon=True) for _ in range(2)]
                    [t.start() for t in both]
                    time.sleep(3 * POLL_S)
                    assert len(took) == 1, took
                    held.close()
                    took[0].close()
                    until(lambda: len(took) == 2)
                    took[1].close()
            finally:
                globals()["free_gb"] = real
                del os.environ["KISS_HEAVY_LOAD"]
            # a killed test, a killed wrapper and a stopped wrapper free the place
            for how in ("test", "wrapper", "stop"):
                one, two = how + "1", how + "2"
                p = start(one)
                until(lambda: has(one))
                pid = int(open(os.path.join(tmp, one + ".pid")).read())
                start(two, free="0")
                until(lambda: err(two))
                if how == "test":
                    os.kill(pid, signal.SIGKILL)
                elif how == "wrapper":
                    p.kill()
                else:
                    p.terminate()
                until(lambda: has(two))
                assert p.wait(5) == {"test": 137, "wrapper": -9, "stop": 143}[how], (how, p.returncode)
                if how == "wrapper":
                    os.kill(pid, signal.SIGKILL)
                end(two)
            if sys.platform == "darwin":           # the cost of a call that need not wait
                def best(cmd):
                    out = []
                    for _ in range(8):
                        t = time.perf_counter()
                        subprocess.run(cmd, check=True, capture_output=True)
                        out.append(time.perf_counter() - t)
                    return min(out)
                direct = ["/usr/bin/true"]
                cost = best([sys.executable, "-I", os.path.abspath(__file__), "run", "--", *direct]) - best(direct)
                assert cost <= 0.1, cost
            kept, fcntl = fcntl, None              # no file lock: at once, one line
            try:
                out = io.StringIO()
                with contextlib.redirect_stderr(out):
                    assert run([sys.executable, "-c", "raise SystemExit(5)"]) == 5
                assert out.getvalue() == "heavy: no queue (no file lock on this computer): starts at once\n", out.getvalue()
            finally:
                fcntl = kept
                for name in ("SIGINT", "SIGTERM", "SIGHUP"):
                    signal.signal(getattr(signal, name), signal.default_int_handler if name == "SIGINT" else signal.SIG_DFL)
        finally:
            for p, name in started:
                open(os.path.join(tmp, name + ".go"), "w").close()
                if p.poll() is None:
                    p.kill()
                p.wait()
            os.environ.pop("KISS_HEAVY_DIR", None)
    print("heavy selftest ok")


def main(argv):
    if argv[1:] == ["--selftest"]:
        return selftest()
    args, facts = argv[2:], None
    if args[:1] == ["--facts"] and len(args) > 1:
        facts, args = args[1], args[2:]
    if argv[1:2] == ["run"] and args[:1] == ["--"] and args[1:]:
        sys.exit(run(args[1:], facts))
    sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
