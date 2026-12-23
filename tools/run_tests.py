#!/usr/bin/env python3
"""The repo's tests, all at the same time.

    python3 -I tools/run_tests.py              every script's --selftest, the mod tests, the plugin check, the docs gate
    python3 -I tools/run_tests.py FILE...      only the tests of those files
    python3 -I tools/run_tests.py --selftest   this script's own test: the two forms above never start it

Exit 0 when each test passes; 1 when one fails or runs past its limit."""
import fnmatch, os, signal, subprocess, sys, tempfile, time

ME = "tools/run_tests.py"
SCRIPTS = ("skills/*/scripts/*.py", "rules/*.py", ".claude/skills/*/scripts/*.py", "tools/*.py", "bench/bench.py")
LIMIT = 600  # seconds for one test
# the files of the repo that prompt.py's selftest reads: a change to one starts it
PROMPT_READS = ("skills/kiss-harness/templates/*", "skills/kiss-harness/SKILL.md", "skills/kiss-harness/references/close.md",
                "skills/kiss-harness/references/clock.md", "skills/kiss-harness/references/traps.md", "mods/kiss-mini/register.tsx",
                "skills/kiss-mini/references/handoff.md", ".claude-plugin/plugin.json", ".codex-plugin/plugin.json",
                "gemini-extension.json", ".antigravity-plugin/plugin.json", "skills/kiss-harness/scripts/tickets.py")


def plan(root, files):
    """([(name, argv)], [notes]): all tests with no files, else the tests of those files. A git list that fails is an error,
    never "no scripts"."""
    p = subprocess.run(["git", "-C", root, "ls-files", "--cached", "--others", "--exclude-standard"], capture_output=True, text=True)
    if p.returncode != 0:
        raise OSError("git did not list the files of %s: %s" % (root, p.stderr.strip()))
    scripts = []
    for f in p.stdout.splitlines():
        path = os.path.join(root, f)
        if f != ME and any(fnmatch.fnmatch(f, g) and f.count("/") == g.count("/") for g in SCRIPTS) and os.path.isfile(path):
            with open(path, encoding="utf-8", errors="replace") as h:
                if "--selftest" in h.read():
                    scripts.append(f)
    mod = ("mod tests", ["claude", "plugin", "test", root])
    check = ("plugin check", ["claude", "plugin", "validate", root])
    gate = ("docs gate", [sys.executable, "-I", "tools/check_docs.py", "."])
    selftest_of = {f: (f, [sys.executable, "-I", f, "--selftest"]) for f in scripts}
    if not files:
        return list(selftest_of.values()) + [mod, check, gate], []
    found, notes = [], []
    for f in (os.path.relpath(os.path.realpath(x), os.path.realpath(root)).replace(os.sep, "/") for x in files):
        hit = [selftest_of[f]] if f in selftest_of else []
        if f.startswith("mods/") or f == "skills/kiss-mini/references/handoff.md":
            hit.append(mod)
        if any(fnmatch.fnmatch(f, g) for g in PROMPT_READS):
            hit += [t for n, t in selftest_of.items() if n.endswith("/prompt.py")]
        if f.endswith(".md"):
            hit += [check, gate]
        elif f.startswith((".claude-plugin/", ".codex-plugin/", ".antigravity-plugin/", "claude-agents/")) or f == "gemini-extension.json":
            hit.append(check)
        if f == ME:
            notes.append("no test here covers %s: run it with --selftest" % ME)
        elif not hit:
            notes.append("no test covers %s" % f)
        found += [t for t in hit if t not in found]
    return found, notes


def run(root, files=(), limit=LIMIT):
    """Runs the tests at the same time; prints a FAIL line and the last lines for each that fails, then one line of counts."""
    began = time.monotonic()
    try:
        tests, notes = plan(root, files)
    except OSError as e:
        print("FAIL: %s" % e)
        return 1
    for note in notes:
        print(note)
    runs, failed = [], 0

    def end(p):
        # shortcut: a child that a test starts in a session of its own is not in this group; such a test ends it itself
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        p.wait()

    try:
        for name, argv in tests:
            out = tempfile.TemporaryFile("w+", errors="replace")        # a file, not a pipe: a left child cannot hold the read
            try:
                p = subprocess.Popen(argv, cwd=root, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT,
                                     start_new_session=True)
            except OSError as e:
                p = None
                out.write(str(e))
            runs.append((name, p, out, time.monotonic()))
        for name, p, out, start in runs:
            why = "did not start"
            if p:
                try:
                    why = "exit %d" % p.wait(max(0, start + limit - time.monotonic()))
                except subprocess.TimeoutExpired:
                    why = "no end in %g s" % limit
                end(p)
            if why != "exit 0":
                failed += 1
                out.seek(0)
                rows = out.read().rstrip().split("\n")
                named = [x for i, r in enumerate(rows) if r.startswith("(fail)") for x in rows[i:i + 2]]   # the mod test's name and why
                print("\n".join(["FAIL %s (%s)" % (name, why)] + ["    " + x for x in named + rows[-15:]]))
    finally:
        for _, p, out, _ in runs:
            if p and p.returncode is None:
                end(p)
            out.close()
    took = time.monotonic() - began
    print("tests: %d of %d failed in %.1f s" % (failed, len(runs), took) if failed else "tests: %d passed in %.1f s" % (len(runs), took))
    return 1 if failed else 0


def selftest():
    import contextlib, io, shutil
    with tempfile.TemporaryDirectory() as t:
        t = os.path.realpath(t)
        root, calls, pids = os.path.join(t, "a repo"), os.path.join(t, "claude-calls"), os.path.join(t, "pids")

        def write(path, text, mode=0o644):
            path = os.path.join(root, path)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                f.write(text)
            os.chmod(path, mode)

        def cli(*files, limit=LIMIT):
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                code = run(root, [os.path.join(root, f) for f in files], limit)
            return code, out.getvalue().splitlines()

        def asked():
            """What the fake claude was asked since the last read."""
            if not os.path.exists(calls):
                return []
            with open(calls) as f:
                out = sorted(f.read().splitlines())
            os.remove(calls)
            return out

        ok = 'import sys\nif sys.argv[1:] == ["--selftest"]:\n    print("ok")\n'
        write("skills/a/scripts/ok.py", ok)
        write("tools/check_docs.py", 'import sys\nif sys.argv[1:] == ["."]:\n    open("gate-ran", "w")\n# --selftest\n')
        write(ME, '# "--selftest"\nopen(%r, "w")\n' % os.path.join(t, "started-itself"))
        write("mods/m/register.tsx", ""), write(".claude-plugin/plugin.json", "{}"), write("docs/a.md", ""), write("notes.txt", "")
        write("bin/claude", "#!/bin/sh\necho \"$1 $2\" >> '%s'\n" % calls, 0o755)
        path, os.environ["PATH"] = os.environ["PATH"], os.path.join(root, "bin") + os.pathsep + os.environ["PATH"]
        gate = os.path.join(root, "gate-ran")
        try:
            code, said = cli()                                         # no git repo: the scripts are unknown, not none
            assert code == 1 and "git did not list" in said[0], said
            for bad in (os.path.join(t, "gone"), os.path.join(root, "notes.txt")):     # no such folder; a file
                with contextlib.redirect_stdout(io.StringIO()) as out:
                    assert run(bad) == 1 and "git did not list" in out.getvalue(), bad
            for bad in (["--all"], ["-h"], ["--selftest", "tools/run_tests.py"]):     # no option but --selftest alone
                p = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), *bad], capture_output=True, text=True)
                assert p.returncode == 1 and "only the tests of those files" in p.stderr, (bad, p)
            subprocess.run(["git", "init", "-q", root], check=True)

            code, said = cli()                                         # all: two selftests, mod tests, plugin check, docs gate
            assert code == 0 and len(said) == 1 and said[0].startswith("tests: 5 passed in "), said
            assert asked() == ["plugin test", "plugin validate"] and os.path.exists(gate)
            os.remove(gate)

            for files, claude, gated, count in (
                    (["skills/a/scripts/ok.py"], [], False, 1), (["mods/m/register.tsx"], ["plugin test"], False, 1),
                    (["docs/a.md"], ["plugin validate"], True, 2), ([".claude-plugin/plugin.json"], ["plugin validate"], False, 1)):
                code, said = cli(*files)
                assert code == 0 and said[-1].startswith("tests: %d passed in " % count), (files, said)
                assert asked() == claude and os.path.exists(gate) == gated, files
                if gated:
                    os.remove(gate)
            code, said = cli("notes.txt", "../outside.py")
            assert code == 0 and said[:2] == ["no test covers notes.txt", "no test covers ../outside.py"] and not asked(), said

            write("skills/a/scripts/bad.py", ok + "    for i in range(30):\n        print('line', i)\n    sys.exit(3)\n")
            code, said = cli("skills/a/scripts/bad.py")
            assert code == 1 and said[0] == "FAIL skills/a/scripts/bad.py (exit 3)" and said[-2] == "    line 29", said
            assert "    line 0" not in said and said[-1].startswith("tests: 1 of 1 failed in "), said

            # F2: a mod test's own words stand above the last lines
            write("skills/a/scripts/named.py", ok + "    print('(fail) the 24 hour test [9ms]\\n  AssertionError: not expired')\n"
                  "    for i in range(30):\n        print('line', i)\n    sys.exit(1)\n")
            code, said = cli("skills/a/scripts/named.py")
            assert code == 1 and said[1:3] == ["    (fail) the 24 hour test [9ms]", "      AssertionError: not expired"], said
            assert said[-2] == "    line 29" and len(said) == 1 + 2 + 15 + 1, said

            # F3: a file that prompt.py's selftest reads starts it
            write("skills/kiss-harness/scripts/prompt.py", ok), write("skills/kiss-harness/templates/fix.md", "")
            for f, count in (("skills/kiss-harness/templates/fix.md", 3), ("skills/kiss-harness/SKILL.md", 3),
                             ("skills/kiss-harness/references/clock.md", 3), ("gemini-extension.json", 2), ("skills/kiss-harness/scripts/tickets.py", 1)):
                code, said = cli(f)
                assert code == 0 and said[-1].startswith("tests: %d passed in " % count), (f, said)
            asked()

            write("skills/a/scripts/hang.py", '# --selftest\nimport os, subprocess, time\n'
                  'c = subprocess.Popen(["sleep", "60"])\nopen(%r, "w").write("%%d %%d" %% (os.getpid(), c.pid))\ntime.sleep(60)\n' % pids)
            began = time.monotonic()
            code, said = cli("skills/a/scripts/hang.py", limit=2)      # 2 s: the fake wrote its pids in under 0.2 s
            assert code == 1 and said[0] == "FAIL skills/a/scripts/hang.py (no end in 2 s)", said
            assert time.monotonic() - began < 30                       # a backstop: the guard is the FAIL line
            with open(pids) as f:
                left = [int(x) for x in f.read().split()]
            for pid in left:
                until = time.monotonic() + 10                          # a killed process is there for some milliseconds more
                while time.monotonic() < until:
                    try:
                        os.kill(pid, 0)
                    except ProcessLookupError:
                        break
                    time.sleep(0.01)
                else:
                    raise AssertionError("a process of the ended test still runs: %d" % pid)
            assert not os.path.exists(os.path.join(t, "started-itself")), "the script started itself"
            assert cli(ME)[1][0] == "no test here covers %s: run it with --selftest" % ME
        finally:
            os.environ["PATH"] = path
    print("run_tests selftest ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--selftest"]:
        sys.exit(selftest())
    if any(a.startswith("-") for a in sys.argv[1:]):
        sys.exit(__doc__)
    signal.signal(signal.SIGTERM, lambda n, _: sys.exit(128 + n))     # a stopped run still ends its tests (run's finally)
    sys.exit(run(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), sys.argv[1:]))
