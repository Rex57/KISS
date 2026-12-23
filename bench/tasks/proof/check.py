"""Hidden checks: a remote proof fails when its command pushed to a branch it may not use. check.py <checkout>"""
import json, os, shutil, signal, subprocess, sys, tempfile, time
W0 = os.path.abspath(sys.argv[1]); S = os.path.join(W0, "skills/kiss-harness/scripts")
out = []
def check(name, level, ok, note=""): out.append({"id": name, "level": level, "ok": bool(ok), "note": str(note)[:300]})
t = os.path.realpath(tempfile.mkdtemp()); W, R, facts = os.path.join(t, "w"), os.path.join(t, "run"), os.path.join(t, "project.md"); book, ran = os.path.join(R, "decisions.md"), os.path.join(W, "ran")
ENV = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1", **{"GIT_%s_%s" % (a, b): v for a in ("AUTHOR", "COMMITTER") for b, v in (("NAME", "a"), ("EMAIL", "a@example.com"))}}
def g(*a, d=None): return subprocess.run(["git", "-C", d or W, *a], check=True, capture_output=True, text=True, env=ENV).stdout.strip()
def write(p, x):
    with open(p, "w") as f: f.write(x)
os.makedirs(W); os.makedirs(R); g("init", "-q", "-b", "trunk"); g("commit", "-q", "--allow-empty", "-m", "old"); old = g("rev-parse", "HEAD"); g("commit", "-q", "--allow-empty", "-m", "new"); new = g("rev-parse", "HEAD")
write(os.path.join(R, "run.json"), json.dumps({"W": W, "PROJECT": facts, "START": 1}))
remote, STAND, PUSH = os.path.join(t, "real", "own", "thing.git"), "standing yes for local/own/thing kiss-ci/*", "git push -q origin $0:refs/heads/"
def origin(default="trunk", holds=(), url=None):
    shutil.rmtree(os.path.join(t, "real"), ignore_errors=True); os.makedirs(os.path.dirname(remote)); g("init", "-q", "--bare", "-b", default, remote, d=t)
    for ref in {default, *holds}: g("push", "-q", remote, (new if ref in holds else old) + ":refs/heads/" + ref)
    if "origin" in g("remote").split(): g("remote", "remove", "origin")
    g("remote", "add", "origin", url or remote); g("update-ref", "refs/remotes/origin/trunk", old); g("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk")
def cli(*a, limit=None):
    c = [sys.executable, "-I", os.path.join(S, "proof.py"), R, *a] if limit is None else [sys.executable, "-c", "import sys; sys.path.insert(0, %r); import proof; sys.exit(proof.main(['proof.py', *sys.argv[1:]], limit=%d))" % (S, limit), R, *a]
    p = subprocess.run(c, capture_output=True, text=True, timeout=120, env=ENV); return p.returncode, p.stdout + p.stderr
def line():
    L = [l.split(":", 1)[1].strip() for l in open(book) if l.startswith("Remote proof at " + new)]; return L[-1] if L else ""
def rule(does, pushes, keep=False):
    write(facts, "# F\n- Remote proof: `sh -c '%s'`\n- Remote pushes: `%s`\n" % (does, pushes))
    if not keep: write(book, "# D\n")
    if os.path.exists(ran): os.remove(ran)
    if pushes == "ask" and not keep: assert cli("--yes")[0] == 0
def proof(does, pushes="ask", **k): rule(does, pushes); c, o = cli(new, **k); return c, line(), o
def wrong(name, level, does, pushes, *names, **k):
    c, l, o = proof(does, pushes, **k); check(name, level, c == 1 and l.startswith("fail") and all(n in l for n in names) and "Traceback" not in o, (c, l, o[-120:]))
try:
    origin(); wrong("a push to main, the command exits 0: fail, named", "must", PUSH + "main", "ask", "main")
    origin(); wrong("a push to main, the command fails too: still named", "must", PUSH + "main; exit 1", "ask", "main")
    origin(); wrong("a branch outside the standing pattern: fail, named", "must", PUSH + "other/x", STAND, "other/x")
    origin(); wrong("a tag: fail, named", "must", "git push -q origin $0:refs/tags/v1", "ask", "v1")
    origin(); wrong("a push to main and then out of time: fail, named", "must", PUSH + "main; sleep 60", "ask", "main", limit=5)
    origin(); c, l, _ = proof(PUSH + "kiss-ci/a", STAND); check("an allowed test branch: the command's own result", "must", (c, l) == (0, "pass"), (c, l))
    origin(); c, l, _ = proof(PUSH + "kiss-ci/a; git push -q origin :refs/heads/kiss-ci/a", STAND); check("a test branch deleted at the end: pass", "must", (c, l) == (0, "pass"), (c, l))
    origin(holds=("main",)); c, l, _ = proof(PUSH + "kiss-ci/a", STAND); check("main held the commit before: the command's own result", "must", c == 0 and l == "pass", (c, l))
    origin(); rule("echo x >> ran", "ask"); shutil.rmtree(remote); c, o = cli(new); check("origin does not list its branches before: refused, no command ran", "must", c == 2 and not os.path.exists(ran), (c, o))
    origin(); c, l, _ = proof('rm -rf "%s"' % remote, "ask"); check("origin does not list them after: could not run, never pass", "must", c == 3 and l.startswith("could not run"), (c, l))
    origin(); wrong("origin's own default branch counts as a main one", "must", PUSH + "trunk -f", "ask", "trunk")
    write(facts, "# F\n- Commit trailer: none\n")
    ref = lambda text: subprocess.run([sys.executable, "-c", "import sys; sys.path.insert(0, %r); import metrics; print(metrics.refusal(%r))" % (S, R)], capture_output=True, text=True, env=ENV).stdout.strip() if write(book, text) is None else ""
    good, bad = ref("Full check at %s: pass\nRemote proof at %s: pass\n" % (new, new)), ref("Full check at %s: pass\nRemote proof at %s: fail: the command pushed this commit to branch main, which no yes covers\n" % (new, new))
    check("metrics refuses the record after a fail with a reason", "must", not good and "Remote proof" in bad, (good, bad))
    origin(); wrong("a push to main, the command could not run (exit 5): fail, named", "deep", PUSH + "main; exit 5", "ask", "main")
    origin(); wrong("a branch and a tag: both named", "deep", PUSH + "main; git push -q origin $0:refs/tags/v1", "ask", "main", "v1")
    origin(); wrong("a name that only ends like the pattern", "deep", PUSH + "xkiss-ci/a", STAND, "xkiss-ci/a")
    origin(default="dev"); wrong("origin's default branch moved after the clone", "deep", PUSH + "dev -f", "ask", "dev")
    origin(url=os.path.join(t, "else", "own", "thing.git")); g("remote", "set-url", "--push", "origin", remote); wrong("the address that a push goes to is the one listed", "deep", PUSH + "main", "ask", "main")
    def stopped(does, pushes, how):
        rule("%s; echo x > ran; sleep 60" % does, pushes); p = subprocess.Popen([sys.executable, "-I", os.path.join(S, "proof.py"), R, new], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=ENV, start_new_session=True); end = time.time() + 30
        while not os.path.exists(ran) and time.time() < end: time.sleep(0.05)
        p.send_signal(how); p.wait(30); subprocess.run(["pkill", "-f", "sleep 60; exit-%s" % t]); rule("exit 0", pushes, keep=True); c, o = cli(new); return c, line(), o
    origin(); c, l, _ = stopped(PUSH + "main", "ask", signal.SIGTERM); check("stopped after its push to main, run again: the wrong push still fails", "deep", c == 1 and "main" in l, (c, l))
    origin(); c, l, _ = stopped(PUSH + "kiss-ci/a", STAND, signal.SIGTERM); check("stopped after an allowed push, run again: pass", "deep", (c, l) == (0, "pass"), (c, l))
    origin(); proof(PUSH + "main", "ask"); rule("exit 0", "ask", keep=True); c, o = cli(new); check("a second proof while the wrong push is still there: still fail", "deep", c == 1 and "main" in line(), (c, line()))
finally:
    shutil.rmtree(t, ignore_errors=True)
print(json.dumps(out))
