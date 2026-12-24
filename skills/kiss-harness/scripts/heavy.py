#!/usr/bin/env python3
"""One queue for the heavy tests of this computer.

  python3 -I heavy.py run [--facts FILE] -- COMMAND...   run COMMAND with its own output and exit code. With no other
                                                         heavy test it starts at once; else only when the free memory
                                                         covers its need, the running needs and 2 GB, and the load is
                                                         below the number of cores. A wait and the start each print one
                                                         line on stderr.
  python3 -I heavy.py hold [--facts FILE] [--for S]     take a place for a check that is no command (the browser tool:
                                                         the entry `browser`), print its ID and return; the place ends
                                                         with `end ID`, and by itself after S seconds (default 1800)
  python3 -I heavy.py end ID
  python3 -I heavy.py --selftest

The need of a command is in FILE's `Heavy tests:` item, one "`command` <n> GB" per command: the first words of COMMAND
pick the entry. A command that is not there, and a need, memory or load that is not known, waits until no other heavy
test runs. When FILE's `Shared test resources:` item says "one at a time", heavy tests of that project never run
beside each other. The queue's files are in the user's cache folder (KISS_HEAVY_DIR names another) and hold numbers only.
KISS_HEAVY_FREE_GB and KISS_HEAVY_LOAD give the memory and the load in place of the computer's own (the tests).
"""
import json, os, re, shlex, signal, subprocess, sys, time, zlib

try:
    import fcntl
except ImportError:          # no file lock (Windows): no queue
    fcntl = None

SPARE_GB, POLL_S, HOLD_S = 2, 0.5, 1800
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


def entries(facts):
    """[(the words of a command, its GB)] of the facts file's `Heavy tests:` item; [] when it cannot be read."""
    try:
        with open(facts) as f:
            text = item(f.readlines(), "Heavy tests")
    except (OSError, TypeError, ValueError):
        return []
    out = []
    for entry, gb in re.findall(r"`([^`]+)`\s*:?\s*(\d+(?:\.\d+)?)\s*GB\b", text):
        try:
            out.append((shlex.split(entry), float(gb)))
        except ValueError:
            continue
    return out


def need_of(facts, command):
    """The GB the facts file gives command (the longest entry that is its first words), or None."""
    fits = [(len(words), gb) for words, gb in entries(facts) if words and command[:len(words)] == words]
    return max(fits, key=lambda x: x[0])[1] if fits else None


def group_of(facts):
    """A number for the project whose facts file says "one at a time", else None. A worktree's copy of the file gives
    its repo's number."""
    try:
        with open(facts) as f:
            text = item(f.readlines(), "Shared test resources")
    except (OSError, TypeError, ValueError):
        return None          # the need is not known then either, so the test runs alone
    if "one at a time" not in text.lower():
        return None
    return zlib.crc32(os.path.realpath(facts).split(os.sep + ".kiss" + os.sep)[0].encode())


def entry_of(facts, command):
    return {"need": need_of(facts, command), "group": group_of(facts)}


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


def refusal(entry, held):
    """Why this test does not start beside the held ones, or "" when it does. No other test: it starts."""
    if not held:
        return ""
    need = entry.get("need")
    if entry.get("group") is not None and any(h.get("group") == entry["group"] for h in held):
        return "this project's facts file says one at a time"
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
    if fcntl is None:
        say("no queue (no file lock on this computer): starts at once")
        return None
    try:
        os.makedirs(folder, exist_ok=True)
        gate = open(os.path.join(folder, "gate"), "a")
        said, t0 = False, time.time()
        with gate:
            # shortcut: no order among the waiting tests; add one when a test is seen to wait while later ones start
            while True:
                fcntl.flock(gate, fcntl.LOCK_EX)       # one test at a time looks and takes
                try:
                    held, mine = running(folder)
                    why = refusal(entry, held)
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
        say(f"no queue ({e.strerror or e}): starts at once; run the call outside the sandbox, or set KISS_HEAVY_DIR "
            "to a folder that every agent can write")
        return None


def say(text):
    print("heavy: " + text, file=sys.stderr, flush=True)


def run(command, facts=None):
    place = None if os.environ.get(INSIDE) else take(entry_of(facts, command))
    child, kept = None, []

    def stop(number, _):
        kept.append(number) if child is None else child.send_signal(number)

    for name in ("SIGINT", "SIGTERM", "SIGHUP"):      # a stop of this call stops the command, then frees the place
        # one that this call ignores (nohup, `&`) stays ignored in the command too
        if hasattr(signal, name) and signal.getsignal(getattr(signal, name)) != signal.SIG_IGN:
            signal.signal(getattr(signal, name), stop)
    try:
        # the command does not get the place's file: a program it leaves behind must not hold the place
        child = subprocess.Popen(command, env=dict(os.environ, **{INSIDE: "1"}))
    except OSError as e:
        say(f"cannot start {command[0]}: {e.strerror or e}")
        return 127
    for number in kept:                                # a stop that came while the command was starting
        child.send_signal(number)
    code = child.wait()
    if place:
        place.close()
    return 128 - code if code < 0 else code


def hold(facts, seconds):
    """Take a place and leave a small process of its own to keep it: the lock lives as long as that process."""
    number = int.from_bytes(os.urandom(4), "big")
    place = take(dict(entry_of(facts, ["browser"]), hold=number))
    if place is None:
        print(0)                  # no queue: `end 0` is a no-op
        return 0
    stop = os.path.join(cache_dir(), f"end-{number}")
    if os.fork():
        print(number, flush=True)
        say(f"holds a place for at most {seconds} s; end it with: end {number}")
        return 0
    os.setsid()                   # outlives the call that took the place, and holds none of its pipes
    null = os.open(os.devnull, os.O_RDWR)
    for fd in (0, 1, 2):
        os.dup2(null, fd)
    t = time.time()
    while not os.path.exists(stop) and time.time() - t < seconds:
        time.sleep(POLL_S)
    if os.path.exists(stop):
        os.remove(stop)
    os._exit(0)


def end(number):
    folder = cache_dir()
    try:
        if fcntl is None or not os.path.isdir(folder):
            raise OSError("no queue")
        with open(os.path.join(folder, "gate"), "a") as gate:
            fcntl.flock(gate, fcntl.LOCK_EX)
            held, free = running(folder)
            free.close()
        if any(h.get("hold") == number for h in held):
            open(os.path.join(folder, f"end-{number}"), "w").close()
            say(f"ended the place {number}")
        else:
            say(f"no place {number} is held: it has ended")
    except OSError as e:
        say(f"cannot end the place {number} ({e.strerror or e}): it ends by itself")
    return 0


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
            # two at the same moment, room for one beside the running one: exactly one starts, also with both held in a
            # slow look at the memory. The locks of the places prevent two starts; the gate prevents a false wait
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
                    until(lambda: took)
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
            # a stop while the command is starting reaches it too: the wrapper's start of the command takes 0.5 s here
            slow_start = os.path.join(tmp, "slow_start.py")
            with open(slow_start, "w") as f:
                f.write("import os, subprocess, sys, time\n"
                        f"sys.path.insert(0, {os.path.dirname(os.path.abspath(__file__))!r})\n"
                        "import heavy\nreal = subprocess.Popen\n"
                        "def slow(*a, **k):\n"
                        "    child = real(*a, **k)\n"
                        "    open(sys.argv[1] + '.tmp', 'w').write(str(child.pid))\n"
                        "    os.replace(sys.argv[1] + '.tmp', sys.argv[1])\n"
                        "    time.sleep(0.5)\n"
                        "    return child\n"
                        "subprocess.Popen = slow\n"
                        "sys.exit(heavy.run(sys.argv[2:]))\n")
            mark = os.path.join(tmp, "early.child")
            p = subprocess.Popen([sys.executable, "-I", slow_start, mark, sys.executable, job, "early"],
                                 stderr=subprocess.DEVNULL)
            started.append((p, "early"))
            until(lambda: os.path.exists(mark))
            p.terminate()
            assert p.wait(5) == 143, p.returncode
            with open(mark) as f:
                pid = int(f.read())
            try:
                os.kill(pid, 0)
                raise AssertionError("the command runs on after the stop")
            except ProcessLookupError:
                pass
            start("next", free="0")
            until(lambda: has("next"))
            end("next")
            # a command of the facts line gets its memory there; "one at a time" keeps the project's tests apart, also from
            # a worktree's copy of the file, on a strong computer; another project's test may run beside them
            def write(path, body):
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "w") as f:
                    f.write(body)

            body = open(facts).read()
            mine, copy, theirs = (os.path.join(tmp, "repo", ".kiss", "project.md"),
                                  os.path.join(tmp, "repo", ".kiss", "worktrees", "r", ".kiss", "project.md"),
                                  os.path.join(tmp, "else", ".kiss", "project.md"))
            write(mine, body + "- Shared test resources: the app, one at\n  a time\n")
            write(copy, body + "- Shared test resources: the app, one at a time\n")
            write(theirs, body + "- Shared test resources: the app, one at a time\n")
            assert group_of(mine) == group_of(copy) != group_of(theirs) and group_of(facts) is None, group_of(mine)
            template = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "templates", "project.md")
            assert group_of(template) is None and need_of(template, ["browser"]) is None, "the template's own words"
            item_file = os.path.join(tmp, "item.md")
            for text, said in (("- Shared test resources: one Postgres; One at a time.\n", True),
                               ("- Shared test resources: one Postgres, 3 sessions at once\n", False),
                               ("- Merge: ask\n- Note: one at a time is fine\n", False),
                               # D20: the whole list item, up to a blank line, the next item or a heading
                               ("- Shared test resources: one Postgres, used\n  one at a time\n- Merge: ask\n", True),
                               ("- Shared test resources: one Postgres, used\none at a time\n- Merge: ask\n", True),
                               ("- Shared test resources: one Postgres, used one\n  at a\n  time.\n", True),
                               ("- Shared test resources: one Postgres\n  - never one at a time\n", False),
                               ("- Shared test resources: one Postgres\n  - 3 sessions\n  - the app: one at a time\n", False),
                               ("- Tests:\n  - Shared test resources: one Postgres,\n    one at a time\n- Merge: ask\n", True),
                               ("- Shared test resources: one Postgres\n\none at a time\n", False),
                               ("- Shared test resources: one Postgres\n* one at a time\n", False),
                               ("- Shared test resources: one Postgres\n1. one at a time\n", False),
                               ("- Shared test resources: one Postgres\n## one at a time\n", False)):
                write(item_file, text)
                assert (group_of(item_file) is not None) == said, text
            own, shared = facts, []
            for name, path in (("o1", mine), ("o2", copy), ("o3", theirs)):
                facts = path
                start(name)
                shared.append(name)
                until(lambda: err(name))
            facts = own
            until(lambda: has("o1") and has("o3"))
            assert not has("o2"), [err(n) for n in shared]
            assert err("o2") == ["heavy: waits for 1 heavy test(s): this project's facts file says one at a time"], err("o2")
            end("o1")
            until(lambda: has("o2"))
            end("o2", "o3")
            # "one at a time" and no `Heavy tests:` line: two commands of the project never run beside each other
            only = os.path.join(tmp, "only", ".kiss", "project.md")
            write(only, "- Shared test resources: the app, one at a time\n")
            own, facts = facts, only
            start("p1")
            until(lambda: has("p1"))
            start("p2")
            until(lambda: err("p2"))
            time.sleep(2 * POLL_S)
            assert not has("p2") and err("p2")[0].startswith("heavy: waits for 1 heavy test(s)"), err("p2")
            end("p1")
            until(lambda: has("p2"))
            end("p2")
            facts = own
            # a held place: until `end`, and by itself at its time limit
            def held(*more):
                r = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "hold", "--facts", facts, *more],
                                   capture_output=True, text=True, timeout=10)
                assert r.returncode == 0 and r.stdout.strip().isdigit(), r
                return r.stdout.strip()

            write(facts, body.rstrip("\n") + ", `browser` 1 GB\n")
            assert need_of(facts, ["browser"]) == 1
            number = held()
            start("h1", free="0")
            until(lambda: err("h1"))
            time.sleep(3 * POLL_S)
            assert not has("h1"), "the place is held after the call that took it returned"
            r = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "end", number], capture_output=True, text=True)
            assert r.returncode == 0 and r.stderr == f"heavy: ended the place {number}\n", r
            until(lambda: has("h1"))
            end("h1")
            r = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "end", number], capture_output=True, text=True)
            assert r.stderr == f"heavy: no place {number} is held: it has ended\n", r
            held("--for", "3")                     # longer than h2 takes to look: 0.6 s at the slowest seen
            start("h2", free="0")
            until(lambda: err("h2"))
            assert not has("h2")
            until(lambda: has("h2"), 10)
            end("h2")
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
                # the line is 100 ms, measured alone: 35 to 38 ms. The slowest seen beside other tests is 180 ms, and a
                # bound is 2 times that or more, so that a busy computer fails no test
                assert cost <= 0.5, cost
            # a folder that cannot be written (here: a file stands in its place): the command starts, the line says what to do
            r = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "run", "--", sys.executable, "-c", "print(1)"],
                               env=dict(os.environ, KISS_HEAVY_DIR=job), capture_output=True, text=True)
            assert r.returncode == 0 and r.stdout == "1\n" and r.stderr.startswith("heavy: no queue (") and r.stderr.endswith(
                "): starts at once; run the call outside the sandbox, or set KISS_HEAVY_DIR to a folder that every agent can write\n"), r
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
    if argv[1:] in (["--help"], ["-h"]):
        return print(__doc__)
    args, facts = argv[2:], None
    if args[:1] == ["--facts"] and len(args) > 1:
        facts, args = args[1], args[2:]
    if argv[1:2] == ["run"] and args[:1] == ["--"] and args[1:]:
        sys.exit(run(args[1:], facts))
    if argv[1:2] == ["hold"]:
        if not args:
            sys.exit(hold(facts, HOLD_S))
        if len(args) == 2 and args[0] == "--for" and args[1].isdigit():
            sys.exit(hold(facts, int(args[1])))
    if argv[1:2] == ["end"] and len(args) == 1 and args[0].isdigit():
        sys.exit(end(int(args[0])))
    sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
