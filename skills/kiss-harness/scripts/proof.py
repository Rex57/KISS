#!/usr/bin/env python3
"""One remote proof of a run: the project's own full test on CI, for one commit (references/remote-proof.md).

  python3 -I proof.py R <sha>     run the facts file's "Remote proof: <command>" as <command> <the full sha>, in W, and
                                  keep "Remote proof at <sha>: <result>" in R/decisions.md: "open" while it runs ("open;
                                  already on <names>" when a branch or tag that no yes covers held the sha before), then
                                  "pass" (exit 0), "fail" (exit 1) or "could not run: <why>" (any other exit, a command
                                  that does not start, no answer in 60 minutes). A second proof of a sha replaces its line
                                  ("could not run again: <why>": the second in a row, or at one sha).
                                  It lists origin's branches and tags before and after the command, whatever its result: one
                                  that points to the sha only after it and that no yes covers (a main branch, a tag, a branch
                                  outside the standing yes's pattern) makes the result "fail: <why>"; with no list after it,
                                  "could not run: <why>". It sees such a push, and does not stop it.
                                  A sha whose line is still open (its proof was stopped) or says "could not run" keeps that
                                  line's names as the list before the command, so a late push of that command counts as new. The names of a line
                                  "fail: the command pushed this commit to <names>, ..." never count as held before: run
                                  again, it is that failure until the owner has taken the commit off them
                                  Exit 0: pass, 1: fail, 3: could not run, 2: refused, the command did not run
  python3 -I proof.py R --yes     record the owner's yes to this run's pushes for the repo that origin names now
  python3 -I proof.py --selftest

Refused: no "Remote proof:" line in the facts file (R/run.json's PROJECT); two "could not run" in a row in this run, or one
after which origin did not list its branches (the close then needs the local full check); no push permission; an origin that does not list its branches. The permission is the facts file's "Remote pushes: standing
yes for <host>/<owner/name> <branch pattern>" when origin is that repo, else ("ask", no line, another repo) the yes that
--yes recorded. The repo is what "gh repo view" answers for origin's push address (a repo that moved answers its new owner),
else the address itself ("local" is the host of a path, and an ssh alias is the host "ssh -G" names); for github.com with
no answer, or when ssh names no host, a standing yes does not hold.
The command starts with no shell and no input.
"""
import fnmatch, json, os, re, shlex, signal, subprocess, sys, time

LIMIT = 60 * 60   # seconds a proof may take
LINE = re.compile(r"^\W*Remote proof at `?([0-9a-f]{40})`?: *(.*)$", re.M)

DEFAULT = re.compile(r"^ref: refs/heads/(\S+)\s+HEAD$", re.M)   # the default branch in what `git ls-remote --symref` prints

YES, YES_END = "Remote push yes for ", ": this run (owner)"   # the line --yes writes; nothing else is a yes
NO_ANSWER = "GitHub did not say who owns it now (`gh repo view` gave no answer)"
PUSHED, NO_YES = "fail: the command pushed this commit to ", ", which no yes covers"
UNRUN, AGAIN, NOT_LISTED = "could not run", "could not run again", "origin did not list its branches"
HELD = "; already on "   # then the names that held the commit before the command, in an open line and in one that could not run
NO_ORIGIN = "the owner and name of W's origin cannot be read from its push address"


def read(path):
    """The file's text, "" when there is none. One that is there and cannot be read is an OSError that names it, never "":
    `put` would write a file with only its own line."""
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except FileNotFoundError:
        return ""
    except UnicodeDecodeError as e:
        raise OSError(f"{path} is no UTF-8 text: {e}") from e


def lines(R):
    """[(full sha, result)] of the run's proofs, in file order."""
    return LINE.findall(read(os.path.join(R, "decisions.md")))


def spent(results):
    """Why no more proofs run in this run, or "": one could not run again (`prove` says when), or what a command pushed is not
    known. No later result takes that back: metrics.py reads the same answer at the close."""
    if any(r.startswith(UNRUN) and NOT_LISTED in r for r in results):
        return f"what an earlier proof pushed is not known ({NOT_LISTED})"
    return "two proofs in a row could not run" if any(r.startswith(AGAIN) for r in results) else ""


def put(R, start, end):
    """Replace the line of R/decisions.md that begins with `start` by start + end, or add it after the last line of this script.
    shortcut: two proofs that write in the same moment can lose one line (the lost one is written again at its result);
    a lock when more than two run at once."""
    path = os.path.join(R, "decisions.md")
    rows = read(path).rstrip("\n").split("\n")
    at = [i for i, x in enumerate(rows) if re.match(r"\W*" + re.escape(start), x.replace("`", ""))]
    ours = [i for i, x in enumerate(rows) if re.match(r"\W*Remote (proof at|push yes for) ", x)]
    if at:
        rows[at[0]] = start + end
    elif ours:
        rows.insert(ours[-1] + 1, start + end)
    else:
        rows += ["", "## Remote proofs", "", start + end]
    tmp = f"{path}.{os.getpid()}.tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            f.write("\n".join(rows) + "\n")
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def value(facts, key):
    """What a facts line says: its first text in backticks, else the whole rest; "" for no line, "none" or a <placeholder>."""
    m = re.search(r"^\W*" + re.escape(key) + r"[ \t*]*(.*)$", facts, re.M)
    v = re.sub(r"^`([^`]+)`.*", r"\1", m.group(1)).strip() if m else ""
    return "" if re.match(r"<|none\b", v) else v


def owner_name(url):
    """(host/owner/name, doubt) behind a push address, or None: the host's own answer when it gives one, else from the address
    ("local" is the host of a path; an ssh alias is its real host). doubt: "", or why the name is not sure: GitHub gave no
    answer, and it sends a push on when the repo moved, or ssh did not name the real host."""
    local = re.fullmatch(r"(?:file://)?/(?:.*/)?([^/]+/[^/]+?)(?:\.git)?/?", url)
    if local:
        return "local/" + local.group(1), ""
    address = re.fullmatch(r"(?:(\w+)://(?:[^/]*@)?([^/:]+)(?::\d+)?/|(?:[^/@:]+@)?([^/:]+):)([^/]+/.*?[^/])(?:\.git)?/?", url)
    if not address:
        return None
    host, name, doubt = address.group(2) or address.group(3), address.group(4), ""
    if host.startswith("-"):              # an option for ssh, no host: git refuses it too
        return None
    if address.group(1) in (None, "ssh"):
        try:                              # prints what ssh would use, and opens no connection
            p = subprocess.run(["ssh", "-G", host], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
            real = re.search(r"^hostname (\S+)$", p.stdout, re.M) if p.returncode == 0 else None
        except (OSError, subprocess.TimeoutExpired):
            real = None
        doubt = "" if real else f"`ssh -G {host}` did not name the real host"
        host = real.group(1) if real else host
    host = host.lower().rstrip(".")
    host = "github.com" if host in ("www.github.com", "ssh.github.com") else host
    try:                                  # an address made new: the remote's own can hold a token
        p = subprocess.run(["gh", "repo", "view", f"https://{host}/{name}", "--json", "nameWithOwner"],
                           capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
        if p.returncode == 0:
            return f"{host}/{json.loads(p.stdout)['nameWithOwner']}", doubt
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
        pass
    return f"{host}/{name}", doubt or (NO_ANSWER if host == "github.com" else "")


def git(W, *args):
    p = subprocess.run(["git", "-C", W, *args], capture_output=True, text=True)
    return p.stdout.strip() if p.returncode == 0 else ""


def origin(W):
    """The one (host/owner/name, doubt) that a push to origin reaches, or None (no origin, an address of another form, two repos)."""
    names = {owner_name(u) for u in git(W, "remote", "get-url", "--push", "--all", "origin").splitlines()}
    return names.pop() if len(names) == 1 else None


def default_branch(W):
    """origin's default branch: what the clone kept of it, else origin's own answer (with no question to a person), or ""."""
    kept = git(W, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").partition("/")[2]
    if kept:
        return kept
    m = DEFAULT.search(ls_remote(W, "origin", "HEAD") or "")
    return m.group(1) if m else ""


def ls_remote(W, *args):
    """What `git ls-remote --symref` prints (with no question to a person), or None when it fails or gives no answer in a minute."""
    try:
        p = subprocess.run(["git", "-C", W, "ls-remote", "--symref", *args], capture_output=True, text=True, timeout=60,
                           stdin=subprocess.DEVNULL, start_new_session=True, env=dict(os.environ, GIT_TERMINAL_PROMPT="0"))
    except subprocess.TimeoutExpired:
        return None
    return p.stdout if p.returncode == 0 else None


def held(W, sha):
    """(the branches and tags that point to sha where a push to origin lands, its default branch or ""), or None when it does not list them."""
    url = git(W, "remote", "get-url", "--push", "origin")
    out = ls_remote(W, "--", url, "HEAD", "refs/heads/*", "refs/tags/*") if url else None
    if out is None:
        return None
    m = DEFAULT.search(out)
    # an annotated tag has a line of its own object and one, with ^{}, of the commit it names
    return set(re.findall(rf"^{sha}\t(refs/(?:heads|tags)/.*?)(?:\^\{{\}})?$", out, re.M)), m.group(1) if m else ""


def on_line(result):
    """The refs that a line names after HELD, or a failure of `wrong_push`."""
    names = re.findall(r"\b(branch|tag) (\S+)", result[:-len(NO_YES)] if result.endswith(NO_YES) else result.partition(HELD)[2])
    return {f"refs/{'tags' if kind == 'tag' else 'heads'}/{name}" for kind, name in names}


def not_covered(refs, main_ones, pattern):
    """The names in refs that a proof may not push: a tag, a main branch, a branch outside the pattern."""
    names = [r.split("/", 2)[1:] for r in sorted(refs)]
    return [("tag " if kind == "tags" else "branch ") + name for kind, name in names
            if kind == "tags" or name in main_ones or not fnmatch.fnmatchcase(name, pattern)]


def wrong_push(before, after, main_ones, pattern):
    """The failure of a command that put the commit where no yes covers it, or "": before are refs, after is `held`'s answer."""
    wrong = not_covered(after[0] - before, main_ones | {after[1]}, pattern)
    return PUSHED + " and ".join(wrong) + NO_YES if wrong else ""


def no_permission(R, W, facts):
    """(why this run may not push a test branch, or ""; the pattern of the branches it may push: "*" with the owner's yes of this run)."""
    at = origin(W)
    if not at:
        return NO_ORIGIN, ""
    repo, doubt = at
    rule = value(facts, "Remote pushes:") or "ask"
    why = f"`Remote pushes: {rule}` gives no yes for {repo}"
    said = (YES + repo + YES_END).lower() in read(os.path.join(R, "decisions.md")).lower().split("\n")
    standing = re.fullmatch(r"standing yes for (\S+/\S+) ([^\s(]\S*)(?: \([^()]*\))?", rule)   # a note may follow it
    if standing:
        default = default_branch(W)
        if any(b and fnmatch.fnmatchcase(b, standing.group(2)) for b in ("main", "master", default)):
            return f"the branch pattern of `Remote pushes: {rule}` also names the main branch: a proof pushes only a test branch", ""
        if standing.group(1).count("/") < 2:
            why = f"`Remote pushes: {rule}` names no host (write `standing yes for <host>/<owner/name> <branch pattern>`; origin is {repo})"
        elif doubt:
            why = f"`Remote pushes: {rule}` does not hold now: {doubt}"
        elif standing.group(1).lower() == repo.lower():
            if default:
                return "", "*" if said else standing.group(2)
            why = f"`Remote pushes: {rule}` does not hold now: origin did not say which branch is its default branch"
    if said:
        return "", "*"
    return f"{why}: ask the owner, then record the yes with `proof.py R --yes`", ""


def answer(command, sha, W, limit):
    """The result of one run of the command."""
    # While the command may run, a stop is only recorded: the `finally` ends the group first, then puts the handlers back, and
    # only then hands the first stop to its own handler. The signals are not blocked instead: the command would inherit that.
    # An ignored one is no function, and stays ignored.
    stops, p, code = [], None, None
    handlers = {s: h for s in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT) for h in [signal.getsignal(s)] if callable(h)}
    try:
        for s in handlers:
            signal.signal(s, lambda n, _: stops.append(n))
        try:
            p = subprocess.Popen(shlex.split(command) + [sha], cwd=W, stdin=subprocess.DEVNULL, start_new_session=True)
        except (OSError, ValueError) as e:
            return f"could not run: {e}"
        end = time.monotonic() + limit
        while code is None and not stops:     # steps of 0.2 s: a recorded stop ends the wait
            try:
                code = p.wait(max(0, min(0.2, end - time.monotonic())))
            except subprocess.TimeoutExpired:
                if time.monotonic() >= end:
                    return f"could not run: no answer in {limit / 60:g} minutes"
    finally:                              # past the limit, or this script was stopped: nothing goes on behind it
        if p and p.poll() is None:
            os.killpg(p.pid, signal.SIGKILL)
            p.wait()
            try:                          # a child that the shell forked in the same instant as the kill
                os.killpg(p.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass
        for s, h in handlers.items():
            signal.signal(s, h)
        for n in stops[:1]:
            handlers[n](n, None)
    return {0: "pass", 1: "fail"}.get(code, f"could not run: exit {code}")


def refuse(why):
    print(f"proof.py refused, no command ran: {why}", file=sys.stderr)
    return 2


def main(argv, limit=LIMIT):
    if argv[1:2] == ["--selftest"] and argv[2:] in ([], *([p] for p in PARTS)):
        return selftest(*argv[2:])
    if argv[1:] in (["--help"], ["-h"]):
        return print(__doc__)
    if len(argv) != 3:
        sys.exit(__doc__)
    try:
        return prove(os.path.abspath(argv[1]), argv[2], limit)
    except OSError as e:                  # a file of the run that cannot be read or written, before the command
        return refuse(e)


def prove(R, arg, limit):
    try:
        run = json.loads(read(os.path.join(R, "run.json")))
        W, facts = run["W"], read(run["PROJECT"])
    except (ValueError, KeyError, TypeError):
        return refuse(f"no W and PROJECT in {R}/run.json (`prompt.py start` writes them)")
    command = value(facts, "Remote proof:")
    if not command:
        return refuse(f"no `Remote proof: <command>` line in {run['PROJECT']}: the close uses the local full check")
    if arg == "--yes":
        at = origin(W)
        if not at:
            return refuse(NO_ORIGIN)
        repo = at[0]
        put(R, YES + repo + ":", YES_END[1:])
        print(f"recorded the owner's yes for {repo} in {R}/decisions.md")
        return 0
    sha = git(W, "rev-parse", "--verify", "--quiet", "--end-of-options", arg + "^{commit}")
    if not sha:
        return refuse(f"{arg} is no commit in {W}")
    start, old = f"Remote proof at {sha}:", dict(lines(R))
    stopped, unrun = (old.get(sha, "").startswith(x) for x in ("open", UNRUN))
    over = spent(list(old.values()))
    if over:
        said = ""
        if stopped:                                       # else a stopped proof would hold the close for ever
            why, pattern = no_permission(R, W, facts)
            now = held(W, sha)
            result = "could not run: stopped before its result"
            if now is None:
                result += f"; {NOT_LISTED}, so what it pushed is not known"
            else:                                         # with no yes that holds now, only a main branch or a tag is surely wrong
                result = wrong_push(on_line(old[sha]), now, {"main", "master", default_branch(W)}, "*" if why else pattern) or (
                    result + (f"; which test branches it may push is not known: {why}" if why else ""))
            put(R, start, " " + result)
            said = f" ({start} {result})"
        return refuse(f"{over}: no more proofs, the close needs the local full check{said}")
    why, pattern = no_permission(R, W, facts)
    if why:
        return refuse(why)
    before = held(W, sha)
    if before is None:
        return refuse(f"{NOT_LISTED} (`git ls-remote`), so what the command pushes cannot be checked")
    main_ones = {"main", "master", before[1], default_branch(W)}
    if stopped or unrun:            # its command may have pushed, also after its end: only its line says what was there before
        before = on_line(old[sha])
    else:
        # a wrong push that the last proof named is not "held before" while it is still there
        before = before[0] - (on_line(old[sha]) if old.get(sha, "").startswith(PUSHED) else set())
    there = not_covered(before, main_ones, pattern)
    there = HELD + " and ".join(there) if there else ""
    if not stopped:
        put(R, start, " open" + there)    # shortcut: a stopped proof hides the "could not run" before it, count it when that costs a run a second hour
    for s in (signal.SIGTERM, signal.SIGHUP):    # a stopped background task, a closed terminal: `answer` still ends the command
        if signal.getsignal(s) != signal.SIG_IGN:                                        # nohup asks to go on
            signal.signal(s, lambda n, _: sys.exit(128 + n))
    result = answer(command, sha, W, limit)
    after = held(W, sha)
    if after is None:
        result = f"{UNRUN}: {NOT_LISTED} after the command, whose own result was: {result}"
    else:
        result = wrong_push(before, after, main_ones, pattern) or result
    if result.startswith(UNRUN):
        try:
            others = [r for s, r in lines(R) if s != sha and not r.startswith("open")]
        except OSError:                                   # `put` below says why
            others = []
        if unrun or others and others[-1].startswith(UNRUN):       # the second in a row, or at this commit
            result = AGAIN + result[len(UNRUN):]
        result += there
    print(f"{start} {result}")
    try:
        put(R, start, " " + result)
    except OSError as e:
        print(f"proof.py: the result is not in the run's record: {e}", file=sys.stderr)
    return 1 if result.startswith("fail") else 0 if result == "pass" else 3


PARTS = ("results", "permission", "pushed", "stops", "named", "addresses", "interrupts")


def selftest(part=""):
    """All parts at the same time, each a process of its own with its own scratch folder; `part` runs one of them here."""
    if not part:
        runs = [(n, subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), "--selftest", n],
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")) for n in PARTS]
        failed = []
        for n, p in runs:
            out = p.communicate()[0]
            if p.returncode:
                print(f"proof selftest: part {n} failed (exit {p.returncode})\n{out}")
                failed.append(n)
        print("proof selftest FAILED: " + ", ".join(failed) if failed else "proof selftest ok")
        return 1 if failed else 0
    import contextlib, io, shutil, tempfile, time
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import metrics
    with tempfile.TemporaryDirectory() as t:
        t = os.path.realpath(t)
        os.environ.update(GIT_CONFIG_GLOBAL=os.devnull, PATH=os.path.join(t, "bin") + os.pathsep + os.environ["PATH"])
        W, R = os.path.join(t, "work tree"), os.path.join(t, "a run")
        facts, book, ran = os.path.join(t, "project.md"), os.path.join(R, "decisions.md"), os.path.join(W, "ran")
        for d in (W, R, os.path.join(t, "bin")):
            os.mkdir(d)

        def write(path, text):
            with open(path, "w") as f:
                f.write(text)

        def gh(says=None):
            """A gh that answers as `gh repo view <address> --json nameWithOwner` does, or fails."""
            p = os.path.join(t, "bin", "gh")
            write(p, "#!/bin/sh\necho \"$3\" >> '" + os.path.join(t, "asked") + "'\n" + (f"echo '{json.dumps({'nameWithOwner': says})}'\n" if says else "exit 1\n"))
            os.chmod(p, 0o755)

        def ssh(works=True):
            """An ssh that answers -G as `ssh -G <host>` does (its first lines) for two aliases and any other host, or fails."""
            p = os.path.join(t, "bin", "ssh")
            write(p, "#!/bin/sh\necho \"$*\" >> '" + os.path.join(t, "ssh-asked") + "'\n" + (
                "case $2 in github-work) r=github.com;; Work) r=host.example;; *) r=$2;; esac\n"
                "printf 'host %s\\nuser git\\nhostname %s\\nport 22\\naddressfamily any\\n' $2 $r\n" if works else "exit 255\n"))
            os.chmod(p, 0o755)

        def g(*a):
            return subprocess.run(["git", "-C", W, *a], capture_output=True, text=True, check=True).stdout.strip()

        real, hub = shutil.which("git"), os.path.join(t, "hub.git")
        subprocess.run(["git", "init", "-q", "--bare", hub], check=True)
        p = os.path.join(t, "bin", "git")                                     # git itself; a host of these tests lists what hub holds
        write(p, "#!/bin/sh\nif [ \"$3 $4 $5\" = 'ls-remote --symref --' ]; then case $6 in /*) ;; *) C=$2; shift 6; "
                 f"exec '{real}' -C \"$C\" ls-remote --symref -- '{hub}' \"$@\";; esac; fi\nexec '{real}' \"$@\"\n")
        os.chmod(p, 0o755)

        def cli(*a, limit=LIMIT):
            out = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                code = main(["proof.py", R, *a], limit)
            return code, out.getvalue()

        def ruled(command, pushes="standing yes for Host.example/Own/thing kiss-ci/*"):
            write(facts, f"# F\n\n- Remote proof: `{command}` (5 parts)\n" + (f"- Remote pushes: `{pushes}`\n" if pushes else ""))
            write(book, "# D\n\n- D1. a rule: yes\n")
            if os.path.exists(ran):
                os.remove(ran)
        g("init", "-q"), g("config", "user.name", "t"), g("config", "user.email", "t@example.com")
        shas = []
        for n in "ab":
            g("commit", "-q", "--allow-empty", "-m", n)
            shas.append(g("rev-parse", "HEAD"))
        a, b = shas
        def cloned():
            """What a clone keeps of origin: its default branch, here trunk."""
            g("update-ref", "refs/remotes/origin/trunk", b), g("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk")
        g("remote", "add", "origin", "https://host.example/own/thing.git"), cloned()
        write(os.path.join(R, "run.json"), json.dumps({"W": W, "PROJECT": facts}))
        gh(), ssh()
        noted = "sh -c 'echo $0 >> ran; exit %s'"

        # A command of a stop test: `ran` holds the shell's pid and its child's, written after the fork.
        forked = "sleep 60 & echo $$ $! > ran.new; mv ran.new ran; wait"

        def pids():
            with open(ran) as f:
                return [int(x) for x in f.read().split()]

        def there(kill, pid):
            try:
                kill(pid, 0)
            except (ProcessLookupError, PermissionError):         # macOS answers "not permitted" for a group of zombies
                return False
            return True

        def gone():
            """A killed group is there for some more milliseconds (up to 10 seen): 10 s is a backstop, its sleep runs 60 s."""
            leader, *child = pids()
            until = time.monotonic() + 10
            while time.monotonic() < until:
                if not there(os.killpg, leader) and not any(there(os.kill, c) for c in child):
                    return True
                time.sleep(0.01)
            return False

        def reap():
            """The backstop of a stop test: its child ends, also after a failed assert."""
            for c in (pids()[1:] if os.path.exists(ran) else []):
                try:
                    os.kill(c, signal.SIGKILL)
                except ProcessLookupError:
                    pass
        def refused(why, *args):
            before = open(book).read()
            code, said = cli(*(args or (a,)))
            assert code == 2 and why in said and not os.path.exists(ran) and open(book).read() == before, (why, code, said)
        remote = os.path.join(t, "real", "own", "thing.git")

        def origin_is(default="trunk", holds=()):
            shutil.rmtree(remote, ignore_errors=True)
            subprocess.run(["git", "init", "-q", "--bare", "-b", default, remote], check=True)
            for ref in (default, *holds):
                g("push", "-q", remote, (b if ref == default and ref not in holds else a) + ":refs/heads/" + ref)
        push, standing = "git push -q origin $0:refs/heads/", "standing yes for local/own/thing kiss-ci/*"
        def proves(does, pushes, limit=LIMIT):
            """The exit and the result of a proof whose command runs `does`; the line in the book is the one it prints."""
            ruled(f"sh -c '{does}'", pushes)
            if pushes == "ask":
                assert cli("--yes")[0] == 0
            code, said = cli(a, limit=limit)
            assert said == f"Remote proof at {a}: {lines(R)[0][1]}\n", (said, lines(R))
            return code, lines(R)[0][1]
        no = "fail: the command pushed this commit to %s, which no yes covers"
        # a stopped proof: what its command pushed is still new for the next run, and what was there before it is not
        def stopped(does, pushes, how, holds=()):
            """The line that is left when a proof is stopped after its command ran `does`."""
            origin_is(holds=holds)
            ruled(f"sh -c '{does}; {forked}'", pushes)
            if pushes == "ask":
                assert cli("--yes")[0] == 0
            p = subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), R, a], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            until = time.monotonic() + 60                                      # a backstop: the start and the push take under a second
            while not os.path.exists(ran) and time.monotonic() < until:
                time.sleep(0.02)
            try:
                p.send_signal(how)
                p.wait()
                if how == signal.SIGKILL:
                    os.killpg(pids()[0], signal.SIGKILL)
                return lines(R)[0][1]
            finally:
                reap()
                os.remove(ran)

        def again(code=0):
            kept = open(book).read()
            ruled(noted % code, open(facts).read().split("Remote pushes: `")[1].split("`")[0])
            write(book, kept)
            exits, said = cli(a)
            if os.path.exists(ran):
                os.remove(ran)
            return exits, lines(R)[0][1], said
        # ... also when a proof of another commit could not run meanwhile, so that this one runs no more
        def ended():
            with open(book, "a") as f:
                f.write(f"Remote proof at {b}: could not run again: exit 2\n")
            code, now, said = again()
            assert code == 2 and "local full check" in said and now in said, (code, said)
            return now

        def results():
            assert LIMIT == 3600, "60 minutes"
            with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "templates", "project.md")) as f:
                template = f.read()
            assert (value(template, "Remote proof:"), value(template, "Remote pushes:")) == ("", "ask"), "an unfilled template turns nothing on"

            # the results
            for code, want, exits in ((0, "pass", 0), (1, "fail", 1), (2, "could not run: exit 2", 3), (127, "could not run: exit 127", 3)):
                ruled(noted % code)
                assert cli(a[:8]) == (exits, f"Remote proof at {a}: {want}\n"), code
                assert open(ran).read() == a + "\n", "the command gets the full sha"
                assert open(book).read() == f"# D\n\n- D1. a rule: yes\n\n## Remote proofs\n\nRemote proof at {a}: {want}\n", open(book).read()
            for command in ("./no-such-command", "sh -c 'open quote"):
                ruled(command)
                assert cli(a)[0] == 3 and lines(R)[0][1].startswith("could not run: "), lines(R)
            ruled("./no-such-command")
            assert "no-such-command" in cli(a)[1], "the reason names the command"
            ruled(f"sh -c '{forked}'")
            try:
                # 1 s: the start of the command, the event this limit must leave time for, was seen to take under 0.1 s
                assert cli(a, limit=1) == (3, f"Remote proof at {a}: could not run: no answer in 0.0166667 minutes\n"), lines(R)
                assert gone(), "past the limit the command and its children are ended"
            finally:
                reap()

            # after one "could not run" the next proof runs, of the same commit too
            c, unran = "c" * 40, "Remote proof at %s: could not run: exit 2\n"
            for record in (unran % b, unran % a, unran % b + f"Remote proof at {c}: open\n", unran % c + f"Remote proof at {b}: fail\n",
                           unran % c + f"Remote proof at {b}: pass\n" + unran % a):
                ruled(noted % 0)
                write(book, record)
                assert cli(a)[0] == 0 and (a, "pass") in lines(R), (record, lines(R))
            # ... after two in a row none does: two commits, or one commit twice (its line says "again")
            ruled(noted % 2)
            assert cli(b)[0] == cli(a)[0] == 3 and lines(R) == [(b, "could not run: exit 2"), (a, "could not run again: exit 2")], lines(R)
            os.remove(ran)
            refused("two proofs in a row could not run: no more proofs, the close needs the local full check")
            for record, result in ((unran % b + f"Remote proof at {c}: open\n", "could not run again: exit 2"),      # an open one is no result
                                   (f"Remote proof at {a}: fail\nRemote proof at {b}: pass\n" + unran % c, "could not run again: exit 2"),
                                   (unran % c + f"Remote proof at {b}: pass\n", "could not run: exit 2")):
                ruled(noted % 2)
                write(book, record)
                assert cli(a)[0] == 3 and dict(lines(R))[a] == result, (record, lines(R))
            ruled(noted % 2)
            assert cli(a)[0] == 3 and cli(a) == (3, f"Remote proof at {a}: could not run again: exit 2\n"), lines(R)
            os.remove(ran)
            for sha in (a, b):
                refused("two proofs in a row could not run", sha)
            for later in ("pass", "fail", "open"):                                 # ... whatever another proof says later
                ruled(noted % 0)
                write(book, unran % b + f"Remote proof at {'d' * 40}: {later}\n" + (unran % c).replace("not run", "not run again"))
                refused("two proofs in a row could not run")
            # ... and one is enough when what its command pushed is not known: a new proof would read that push as an old one
            for why in ("origin did not list its branches after the command, whose own result was: pass",
                        "stopped before its result; origin did not list its branches, so what it pushed is not known"):
                ruled(noted % 0)
                write(book, f"Remote proof at {a}: could not run: {why}\nRemote proof at {b}: pass\n")
                refused("what an earlier proof pushed is not known")
            # a stopped proof does not hold the close when no more proofs run
            ruled(noted % 0)
            write(book, f"Remote proof at {a}: open\n" + unran % b + (unran % c).replace("not run", "not run again"))
            code, said = cli(a)
            assert code == 2 and "local full check" in said and not os.path.exists(ran), said
            assert lines(R) == [(a, "could not run: stopped before its result"), (b, "could not run: exit 2"), (c, "could not run again: exit 2")], lines(R)

            # a decisions.md that cannot be read is never replaced: the owner's rulings stand
            for bad in (None, b"- D1. a rule: yes \xff\n"):                       # a folder in its place; no UTF-8
                ruled(noted % 0)
                os.remove(book)
                if bad is None:
                    os.mkdir(book)
                else:
                    with open(book, "wb") as f:
                        f.write(bad)
                for arg in (a, "--yes"):
                    code, said = cli(arg)
                    assert code == 2 and book in said and not os.path.exists(ran), (bad, arg, code, said)
                    assert ".tmp" not in said, "it stops at the read, before any write: " + said
                    assert os.listdir(book) == [] if bad is None else open(book, "rb").read() == bad, (bad, arg)
                if bad is None:
                    os.rmdir(book)
            ruled("sh -c 'printf \"\\377\" >> \"../a run/decisions.md\"; exit 1'")  # it turns bad while the command runs
            code, said = cli(a)
            assert code == 1 and f"Remote proof at {a}: fail\n" in said and book in said, (code, said)
            assert open(book, "rb").read() == f"# D\n\n- D1. a rule: yes\n\n## Remote proofs\n\nRemote proof at {a}: open\n".encode() + b"\xff"
            ruled(noted % 0)
            os.remove(book)
            assert cli(a)[0] == 0 and lines(R) == [(a, "pass")], "no file yet: a new one"

        def permission():
            # the permission: refused before the command, with the reason, and nothing written
            for pushes in ("ask", None, "standing yes for host.example/other/thing kiss-ci/*", "standing yes for host.example/own/other kiss-ci/*",
                           "standing yes for else.example/own/thing kiss-ci/*", "standing yes for host.example/own/thing", "standing yes"):
                ruled(noted % 0, pushes)
                refused("no yes for host.example/own/thing: ask the owner")
                assert cli("--yes")[0] == 0 and "Remote push yes for host.example/own/thing: this run (owner)\n" in open(book).read()
                assert cli(a)[0] == 0 and lines(R) == [(a, "pass")], pushes       # the run's yes lets it run
            # a note in parentheses after a standing yes is no part of it, with the backticks or without; any other word may be a condition
            yes = "standing yes for host.example/own/thing kiss-ci/*"
            for line, holds in ((yes, True), (yes + ' (owner, 2026-12-24: "yes", `main` still asks)', True), (f"`{yes}` (owner)", True),
                                (f"`{yes} (owner)`", True), (yes + " until Friday", False), (yes + " and main", False), (yes + " (owner) until Friday", False),
                                (yes + " (owner), not for a release", False), (yes + " (until Friday", False), (yes.replace(" kiss-ci/*", "") + " (owner)", False),
                                (yes.replace("own/thing", "own/other") + " (owner)", False), (yes.replace(" kiss-ci/*", "") + " (the owner)", False)):
                ruled(noted % 0, None)
                with open(facts, "a") as f:
                    f.write(f"- Remote pushes: {line}\n")
                if holds:
                    assert cli(a)[0] == 0 and lines(R) == [(a, "pass")], line
                else:
                    refused("no yes for host.example/own/thing: ask the owner")
            for said in ("no (owner)", "", "this run (owner)? not yet", "this run"):   # only the line that --yes writes is a yes
                ruled(noted % 0, "ask")
                write(book, f"Remote push yes for host.example/own/thing: {said}\n")
                refused("no yes for host.example/own/thing")
            ruled(noted % 0, "ask")
            assert cli("--yes")[0] == 0 and cli(a)[0] == 0
            gh("new/thing")                                                       # the repo moved after that yes
            os.remove(ran)
            refused("no yes for host.example/new/thing")
            gh()
            for pattern in ("*", "ma*", "main", "master"):
                ruled(noted % 0, "standing yes for host.example/own/thing " + pattern)
                refused("main branch")
            ruled(noted % 0, "standing yes for host.example/own/thing tr*")
            refused("main branch")
            # a repo that keeps no default branch of origin: origin answers, or a standing yes does not hold
            g("symbolic-ref", "-d", "refs/remotes/origin/HEAD")
            bare = os.path.join(t, "own", "thing.git")
            subprocess.run(["git", "init", "-q", "--bare", "-b", "trunk", bare], check=True)
            g("remote", "set-url", "origin", bare)
            for has in (False, True):                                             # an empty origin names no default branch
                if has:
                    g("push", "-q", "origin", b + ":refs/heads/trunk")
                ruled(noted % 0, "standing yes for local/own/thing tr*")
                refused("main branch" if has else "default branch")
                ruled(noted % 0, "standing yes for local/own/thing kiss-ci/*")
                if has:
                    assert cli(a)[0] == 0
            g("remote", "set-url", "origin", os.path.join(t, "gone", "own", "thing.git"))
            ruled(noted % 0, "standing yes for local/own/thing kiss-ci/*")
            refused("default branch")
            assert cli("--yes")[0] == 0
            refused("origin did not list its branches")                           # run 17 D5: also with the owner's yes of this run
            ruled(noted % 0, "standing yes for local/own/thing ma*")
            refused("main branch")
            g("remote", "set-url", "origin", "https://host.example/own/thing.git"), cloned()
            ruled(noted % 0, "standing yes for own/thing kiss-ci/*")                # the old form, with no host
            refused("`standing yes for <host>/<owner/name> <branch pattern>`")
            # github.com sends a push on to the repo's new owner: only its own answer makes a standing yes hold
            for address in ("https://github.com/own/thing.git", "git@github.com:own/thing.git", "ssh://git@ssh.github.com:443/own/thing.git",
                            "git@github-work:own/thing.git", "ssh://github-work/own/thing"):
                g("remote", "set-url", "origin", address)
                ruled(noted % 0, "standing yes for github.com/own/thing kiss-ci/*")
                refused("GitHub did not say who owns it now")
                assert cli("--yes")[0] == 0 and "\nRemote push yes for github.com/own/thing: this run (owner)\n" in open(book).read()
                assert cli(a)[0] == 0, "the owner's yes of this run"
                gh("own/thing")
                ruled(noted % 0, "standing yes for github.com/own/thing kiss-ci/*")
                assert cli(a)[0] == 0, address
                gh("new/thing")
                ruled(noted % 0, "standing yes for github.com/own/thing kiss-ci/*")
                refused("no yes for github.com/new/thing")
                gh()
            # an ssh address whose real host ssh does not tell: a standing yes does not hold, the owner's yes of this run does
            g("remote", "set-url", "origin", "git@github-work:own/thing.git")
            ruled(noted % 0, "standing yes for github-work/own/thing kiss-ci/*")   # a yes for the alias's own name
            refused("GitHub did not say who owns it now")
            ssh(works=False), gh("own/thing")
            for address, host in (("git@github-work:own/thing.git", "github-work"), ("git@host.example:own/thing.git", "host.example")):
                g("remote", "set-url", "origin", address)
                for named in {host, "github.com"}:
                    ruled(noted % 0, f"standing yes for {named}/own/thing kiss-ci/*")
                    refused(f"`ssh -G {host}` did not name the real host")
                assert cli("--yes")[0] == 0 and cli(a)[0] == 0, address
            ssh(), gh(), ruled(noted % 0)
            g("remote", "set-url", "origin", "https://host.example/own/thing.git")
            for text in ("# F\n", "- Remote proof: none (owner declined)\n", "- Remote proof: `<command>`\n"):
                write(facts, text)
                refused("no `Remote proof: <command>` line")
                refused("no `Remote proof: <command>` line", "--yes")
            ruled(noted % 0)
            for bad in ("no-such-ref", "-x", "0" * 40):
                refused("is no commit", bad)
            for address in ("nonsense", "https://host.example/", "../thing"):
                g("remote", "set-url", "origin", address)
                refused("cannot be read")
                refused("cannot be read", "--yes")
            g("remote", "set-url", "origin", "https://host.example/own/thing"), g("remote", "set-url", "--add", "--push", "origin", "https://host.example/own/thing")
            g("remote", "set-url", "--add", "--push", "origin", "https://host.example/else/thing")
            refused("cannot be read")                                             # one push would reach two repos
            g("remote", "remove", "origin")
            refused("cannot be read")

        def pushed():
            # run 17 D5: what the command pushed, with a real remote: a branch or a tag that no yes covers makes the proof fail
            g("remote", "set-url", "origin", remote), cloned()
            for does, pushes, where in (
                    (push + "main", "ask", "branch main"), (push + "main", standing, "branch main"), (push + "main; exit 1", "ask", "branch main"),
                    (push + "main; exit 5", "ask", "branch main"), (push + "master", "ask", "branch master"), (push + "trunk -f", "ask", "branch trunk"),
                    (push + "other/x", standing, "branch other/x"), (push + "xkiss-ci/a", standing, "branch xkiss-ci/a"),
                    ("git push -q origin $0:refs/tags/v1", "ask", "tag v1"), ("git push -q origin $0:refs/tags/kiss-ci/a", standing, "tag kiss-ci/a"),
                    ("git tag -f -a -m x v2 $0 >&2; git push -q origin refs/tags/v2", "ask", "tag v2"),
                    (push + "kiss-ci/a; " + push + "main; git push -q origin $0:refs/tags/v1", standing, "branch main and tag v1")):
                origin_is()
                assert proves(does, pushes) == (1, no % where), (does, pushes, lines(R))
            origin_is()
            # 5 s: a push to a folder, the event this limit must leave time for, was seen to take under 0.3 s
            assert proves(push + "main; sleep 60", "ask", limit=5) == (1, no % "branch main"), "it pushed to main and then ran out of time"
            origin_is(default="dev")                                              # the default branch moved after the clone (it keeps trunk)
            assert proves(push + "dev -f", "ask") == (1, no % "branch dev")
            for does, pushes, holds, want in (
                    (push + "kiss-ci/a", standing, (), (0, "pass")), (push + "kiss-ci/a; exit 1", standing, (), (1, "fail")),
                    (push + "kiss-ci/a; exit 2", standing, (), (3, "could not run: exit 2")), (push + "other/x", "ask", (), (0, "pass")),
                    (push + "kiss-ci/a; git push -q origin :refs/heads/kiss-ci/a", standing, (), (0, "pass")),
                    (push + "kiss-ci/a; " + push + "main", standing, ("main", "trunk", "old/x"), (0, "pass")),
                    ("exit 1", "ask", ("main",), (1, "fail"))):
                origin_is(holds=holds)
                assert proves(does, pushes) == want, (does, pushes, holds, lines(R))
            origin_is()
            ruled(f"sh -c '{push}other/x'", standing)                             # a yes for the run beside the standing one: any test branch
            assert cli("--yes")[0] == 0 and cli(a)[0] == 0, lines(R)
            g("remote", "set-url", "origin", os.path.join(t, "else", "thing")), g("remote", "set-url", "--push", "origin", remote)
            assert proves(push + "main", "ask") == (1, no % "branch main"), "the address a push goes to is the one listed"
            g("remote", "remove", "origin"), g("remote", "add", "origin", remote), cloned()
            for own, code in (("pass", 0), ("fail", 1), ("could not run: exit 7", 7)):
                origin_is()
                assert proves(f"rm -rf \"{remote}\"; exit {code}", "ask") == (
                    3, f"could not run: origin did not list its branches after the command, whose own result was: {own}"), lines(R)
            ruled(noted % 0, standing)                                            # origin is gone now: the command does not start
            refused("origin did not list its branches")

        def stops():
            g("remote", "set-url", "origin", remote), cloned()
            for how in (signal.SIGTERM, signal.SIGKILL):
                for pushes in ("ask", standing):
                    assert stopped(push + "main", pushes, how) == "open"
                    assert again()[:2] == (1, no % "branch main"), (how, pushes, lines(R))
            for code, want in ((0, (0, "pass")), (1, (1, "fail"))):
                assert stopped("true", standing, signal.SIGTERM) == "open" and again(code)[:2] == want, lines(R)
                assert stopped(push + "kiss-ci/a", standing, signal.SIGTERM) == "open" and again(code)[:2] == want, lines(R)
                assert stopped("true", standing, signal.SIGTERM, ("main", "trunk", "kiss-ci/a")) == "open; already on branch main and branch trunk", lines(R)
                assert again(code)[:2] == want, lines(R)
            assert stopped("git push -q origin $0:refs/tags/v1", "ask", signal.SIGTERM, ("main",)) == "open; already on branch main"
            g("push", "-q", "origin", a + ":refs/tags/v1")                         # pushed by the stopped command: the tag is new, main is not
            assert again()[:2] == (1, no % "tag v1"), lines(R)

        def named():
            g("remote", "set-url", "origin", remote), cloned()
            # a wrong push that a proof has named stays the failure of each next one, until the owner takes the commit off that branch
            for does, holds, names in ((push + "main", (), "branch main"), (push + "main; git push -q origin $0:refs/tags/v1", (), "branch main and tag v1"),
                                       (push + "main", ("odd,x",), "branch main"), (push + "odd,x", (), "branch odd,x")):
                origin_is(holds=holds)
                assert proves(does, standing) == (1, no % names), lines(R)
                assert again()[:2] == (1, no % names) and again(1)[:2] == (1, no % names), lines(R)
                g("push", "-q", "-f", "origin", *(f"{b}:refs/{ref}" for ref in (["tags/v1"] if "tag" in names else []) + [
                    "heads/" + ("odd,x" if "odd" in names else "main")]))
                assert again()[:2] == (0, "pass"), lines(R)
            # a push that lands after a proof that could not run is new for the next one; what was there before the first is not
            for held_first, want in (((), (1, no % "branch main")), (("main",), (0, "pass"))):
                origin_is(holds=held_first)
                assert proves("exit 2", standing) == (3, "could not run: exit 2" + ("; already on branch main" if held_first else "")), lines(R)
                g("push", "-q", "-f", "origin", a + ":refs/heads/main")
                assert again()[:2] == want, lines(R)
            origin_is()                                                           # the open line of the second proof does not name it as held before
            assert proves(push + "main", standing)[0] == 1
            kept = open(book).read()
            ruled("sh -c 'cp \"../a run/decisions.md\" seen'", standing), write(book, kept)
            assert cli(a)[0] == 1 and f"Remote proof at {a}: open\n" in open(os.path.join(W, "seen")).read(), open(os.path.join(W, "seen")).read()
            for code, want in ((0, (0, "pass")), (1, (1, "fail"))):               # a failed test names no push
                origin_is(holds=("main",))
                assert proves("exit 1", standing) == (1, "fail") and again(code)[:2] == want, lines(R)

            assert stopped(push + "main", standing, signal.SIGTERM) == "open" and ended() == no % "branch main", lines(R)
            assert stopped(push + "kiss-ci/a", standing, signal.SIGTERM) == "open" and ended() == "could not run: stopped before its result", lines(R)
            assert stopped("true", standing, signal.SIGTERM, ("main",)) == "open; already on branch main"
            assert ended() == "could not run: stopped before its result", lines(R)
            assert stopped(push + "main", standing, signal.SIGTERM) == "open"
            shutil.rmtree(remote)
            assert ended() == "could not run: stopped before its result; origin did not list its branches, so what it pushed is not known", lines(R)
            assert stopped(push + "kiss-ci/a", standing, signal.SIGTERM) == "open"  # the yes does not hold now: a test branch is no wrong push
            write(facts, open(facts).read().replace("standing yes for local/own/thing kiss-ci/*", "ask"))
            assert ended().startswith("could not run: stopped before its result; which test branches it may push is not known: "), lines(R)
            assert stopped(push + "main", standing, signal.SIGTERM) == "open"
            write(facts, open(facts).read().replace("standing yes for local/own/thing kiss-ci/*", "ask"))
            assert ended() == no % "branch main", lines(R)
            g("remote", "remove", "origin")

        def addresses():
            # the host, owner and name: from the address, or the host's answer for it; sure, but for github.com with no answer
            for address, want, sure in (
                    ("https://host.example/own/thing.git", "host.example/own/thing", True), ("https://host.example/own/thing/", "host.example/own/thing", True),
                    ("https://me:secret@host.example:8443/own/thing", "host.example/own/thing", True), ("git@host.example:own/thing.git", "host.example/own/thing", True),
                    ("host.example:own/thing", "host.example/own/thing", True), ("ssh://git@host.example:22/own/thing.git", "host.example/own/thing", True),
                    ("https://host.example/group/own/thing.git", "host.example/group/own/thing", True), ("/some/place/own/thing.git", "local/own/thing", True),
                    ("file:///some/own/thing.git", "local/own/thing", True), ("https://GitHub.com/own/thing", "github.com/own/thing", False),
                    ("https://me:secret@www.github.com/own/thing", "github.com/own/thing", False), ("git@github-work:own/thing", "github.com/own/thing", False),
                    ("Work:own/thing.git", "host.example/own/thing", True), ("ssh://git@Work:22/own/thing", "host.example/own/thing", True)):
                assert owner_name(address) == (want, "" if sure else NO_ANSWER), (address, owner_name(address))
            assert "secret" not in open(os.path.join(t, "asked")).read(), "no token in another program's arguments"
            gh("new/thing")
            for address, want in (("https://host.example/own/thing.git", "host.example/new/thing"), ("git@github.com:own/thing.git", "github.com/new/thing")):
                assert owner_name(address) == (want, ""), address
            gh()
            with open(os.path.join(t, "ssh-asked"), "w"):
                pass
            for address in ("https://github-work/own/thing", "/some/own/thing.git"):
                owner_name(address)
            for address in ("-oProxyCommand=x:own/thing", "git@-oProxyCommand=x:own/thing", "ssh://-oProxyCommand=x/own/thing"):
                assert owner_name(address) is None, address
            assert open(os.path.join(t, "ssh-asked")).read() == "", "ssh is asked only for an ssh address, and never gets an option"
            os.remove(os.path.join(t, "bin", "ssh"))
            path, os.environ["PATH"] = os.environ["PATH"], os.path.join(t, "bin")     # no ssh at all
            assert owner_name("git@host.example:own/thing") == ("host.example/own/thing", "`ssh -G host.example` did not name the real host")
            os.environ["PATH"] = path
            ssh()

        def interrupts():
            # an interrupt: the open line stays, the metrics record names it, a new proof of the same sha replaces it
            g("remote", "set-url", "origin", "git@host.example:own/thing.git"), cloned()
            for stop in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT, signal.SIGKILL):
                ruled(f"sh -c '{forked}'")
                write(book, f"Full check at {b}: pass\n")
                p = subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), R, b], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     preexec_fn=lambda: [signal.signal(s, signal.SIG_DFL) for s in (signal.SIGHUP, signal.SIGINT)])   # also when this test runs under nohup, or behind an &
                until = time.monotonic() + 60                                      # a backstop: the start takes under a second
                while not os.path.exists(ran) and time.monotonic() < until:
                    time.sleep(0.02)
                try:
                    p.send_signal(stop)
                    assert p.wait() == {signal.SIGTERM: 143, signal.SIGHUP: 129}.get(stop, -stop), (stop, p.returncode)
                    if stop == signal.SIGKILL:                                    # nothing can run after it: end the command here
                        os.killpg(pids()[0], signal.SIGKILL)
                    assert gone(), stop
                    assert lines(R) == [(b, "open")] and f"Remote proof at {b}: open" in metrics.refusal(R), (lines(R), metrics.refusal(R))
                finally:
                    reap()
                os.remove(ran)
            # ... also when it comes while the command starts: here Popen returns only after the signal
            go, stops = os.path.join(t, "go"), (signal.SIGTERM, signal.SIGHUP, signal.SIGINT)
            late = ("import os, subprocess, sys, time\nsys.path.insert(0, sys.argv.pop(1))\nimport proof\ngo, real = sys.argv.pop(1), subprocess.Popen\n"
                    "def popen(args, **more):\n    p, until = real(args, **more), time.monotonic() + 60\n"
                    "    while args[0] == 'sh' and not os.path.exists(go) and time.monotonic() < until:\n        time.sleep(0.01)\n    return p\n"
                    "subprocess.Popen = popen\nsys.exit(proof.main(sys.argv))\n")

            def late_stop(does, how, *sent):
                """The exit of a proof that gets the signals `sent` while its command starts; `how`: what they did before, as it was started."""
                ruled(f"sh -c '{does}'")
                for old in (go, ran):
                    if os.path.exists(old):
                        os.remove(old)
                p = subprocess.Popen([sys.executable, "-I", "-c", late, os.path.dirname(os.path.abspath(__file__)), go, R, b], stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, preexec_fn=lambda: [signal.signal(s, how) for s in stops])
                until = time.monotonic() + 60                                      # a backstop, as above
                while not os.path.exists(ran) and time.monotonic() < until:
                    time.sleep(0.02)
                for s in sent:
                    p.send_signal(s)
                with open(go, "w"):
                    return p.wait()
            for stop, code in zip(stops, (143, 129, -signal.SIGINT)):
                try:
                    assert late_stop(forked, signal.SIG_DFL, stop) == code, stop
                    assert gone() and lines(R) == [(b, "open")], (stop, lines(R))
                finally:
                    reap()
            assert late_stop("echo $$ > ran.new; mv ran.new ran; exit 0", signal.SIG_IGN, *stops) == 0 and lines(R) == [(b, "pass")], "ignored at the start: it goes on"
            # two stops that wait together (the proof is halted while they come): the second cannot end it before the group
            ruled(f"sh -c '{forked}'")
            write(book, f"Full check at {b}: pass\n")
            p = subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), R, b], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 preexec_fn=lambda: [signal.signal(s, signal.SIG_DFL) for s in (signal.SIGHUP, signal.SIGINT)])
            until = time.monotonic() + 60                                          # a backstop, as above
            while not os.path.exists(ran) and time.monotonic() < until:
                time.sleep(0.02)
            try:
                for s in (signal.SIGSTOP, signal.SIGINT, signal.SIGTERM, signal.SIGCONT):
                    p.send_signal(s)
                assert p.wait() in (-signal.SIGINT, 143), p.returncode
                assert gone() and lines(R) == [(b, "open")], lines(R)
            finally:
                reap()
            # ... and a second stop in the moment before the kill of the group (here sent by the kill itself), after the first one
            hooked = ("import os, signal, sys, time\nsys.path.insert(0, sys.argv.pop(1))\nimport proof\nreal = os.killpg\n"
                      "def killpg(pid, sig):\n    if sig == signal.SIGKILL:\n        os.kill(os.getpid(), signal.SIGTERM)\n        time.sleep(0.2)\n"
                      "    return real(pid, sig)\nos.killpg = killpg\nsys.exit(proof.main(sys.argv))\n")
            os.remove(ran)
            p = subprocess.Popen([sys.executable, "-I", "-c", hooked, os.path.dirname(os.path.abspath(__file__)), R, b], stdout=subprocess.DEVNULL,
                                 stderr=subprocess.DEVNULL, preexec_fn=lambda: [signal.signal(s, signal.SIG_DFL) for s in (signal.SIGHUP, signal.SIGINT)])
            until = time.monotonic() + 60                                          # a backstop, as above
            while not os.path.exists(ran) and time.monotonic() < until:
                time.sleep(0.02)
            try:
                p.send_signal(signal.SIGINT)
                assert p.wait() == -signal.SIGINT, p.returncode
                assert gone() and lines(R) == [(b, "open")], lines(R)
            finally:
                reap()
            ruled(noted % 0)
            write(book, f"Full check at {b}: pass\n- Remote proof at `{b}`: open\n\n## Triage\n")
            assert cli(b)[0] == 0 and metrics.refusal(R) == "", metrics.refusal(R)
            assert open(book).read() == f"Full check at {b}: pass\nRemote proof at {b}: pass\n\n## Triage\n", open(book).read()
            assert cli(a)[0] == 0 and open(book).read().split("\n")[1:4] == [f"Remote proof at {b}: pass", f"Remote proof at {a}: pass", ""], "beside the other proofs"
            assert not [x for x in os.listdir(R) if x.endswith(".tmp")]

        {f.__name__: f for f in (results, permission, pushed, stops, named, addresses, interrupts)}[part]()


if __name__ == "__main__":
    sys.exit(main(sys.argv))
