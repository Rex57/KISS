"""Hidden checks: one command for the leak scan. check.py <checkout>"""
import json, os, shutil, subprocess, sys, tempfile
W = os.path.abspath(sys.argv[1]); S = os.path.join(W, "tools/leak_scan.py")
out = []
def check(name, level, ok, note=""): out.append({"id": name, "level": level, "ok": bool(ok), "note": str(note)[:300]})
t = os.path.realpath(tempfile.mkdtemp()); n = 0
ENV = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1", **{"GIT_%s_%s" % (a, b): v for a in ("AUTHOR", "COMMITTER") for b, v in (("NAME", "a"), ("EMAIL", "a@example.com"))}}
def g(d, *a): return subprocess.run(["git", "-C", d, *a], check=True, capture_output=True, text=True, env=ENV).stdout.strip()
def put(d, path, text):
    p = os.path.join(d, path); os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, "wb").write(text if isinstance(text, bytes) else text.encode())
def commit(d, msg="change", **files):
    for p, x in files.pop("files", {}).items(): put(d, p, x)
    g(d, "add", "-A"); g(d, "commit", "-q", "--allow-empty", "-m", msg); return g(d, "rev-parse", "HEAD")
WORDS = "# private words\nzebracorp\n10\\.9\\.8\\.\n"
def repo(words=WORDS):
    global n; n += 1
    d, o = os.path.join(t, "c%d" % n), os.path.join(t, "o%d.git" % n)
    g(t, "init", "-q", "--bare", "-b", "main", o); g(t, "init", "-q", "-b", "main", d); g(d, "remote", "add", "origin", o)
    put(d, ".gitignore", ".kiss/\n"); commit(d, "first", files={"a.txt": "hello\n"}); g(d, "push", "-q", "-u", "origin", "main")
    if words is not None: put(d, ".kiss/leak-words.txt", words)
    return d
def scan(d, *a):
    try: p = subprocess.run([sys.executable, "-I", S, d, *a], capture_output=True, text=True, timeout=60, cwd=t, env=ENV)
    except subprocess.TimeoutExpired: return 99, "timeout"
    return p.returncode, p.stdout + p.stderr
def found(name, level, d, sha, *places, args=()):
    c, o = scan(d, *args); check(name, level, c == 1 and (not sha or sha[:7] in o) and all(p in o for p in places) and "Traceback" not in o, "exit %s: %s" % (c, o))
if not os.path.exists(S):
    print(json.dumps([{"id": "the script exists", "level": "must", "ok": False, "note": "no tools/leak_scan.py"}])); sys.exit()
d = repo(); commit(d, "two"); commit(d, "three"); c, o = scan(d); check("a clean range: exit 0, the count of commits, nothing found", "must", c == 0 and "2" in o and "nothing" in o.lower(), (c, o))
d = repo(); commit(d, "x", files={"b.txt": "ZebraCorp\n"}); g(d, "push", "-q"); c, o = scan(d); check("no new commit: the files of HEAD are still read", "must", c == 1 and "b.txt" in o, (c, o))
d = repo(); s = commit(d, "x", files={"b.txt": "at ZEBRACORP now\n"}); found("a word in a file at HEAD, in other case", "must", d, s, "b.txt")
d = repo(); s = commit(d, "x", files={"b.txt": "zebracorp\n"}); os.remove(os.path.join(d, "b.txt")); commit(d, "y"); found("a word that only an older commit holds", "must", d, s, "b.txt")
d = repo(); s = commit(d, "for zebracorp"); commit(d, "z"); found("a word in a commit message", "must", d, s)
d = repo(); s = commit(d, "x", files={"zebracorp.md": "x\n"}); found("a word in a file name", "must", d, s, "zebracorp.md")
for name, words in (("no words file", None), ("a words file with only comments", "# a\n# b\n"), ("a pattern that does not parse", "zebra(\n")):
    d = repo(words); commit(d, "x"); c, o = scan(d); check(name + ": refused, exit 2, never nothing found", "must", c == 2 and "nothing found" not in o.lower() and o.strip() and "Traceback" not in o, (c, o))
d = repo(); c, o = scan(d, "nosuch..HEAD"); check("an unknown range: refused, exit 2", "must", c == 2 and "nothing found" not in o.lower() and "Traceback" not in o, (c, o))
os.makedirs(os.path.join(t, "plain")); c, o = scan(os.path.join(t, "plain")); check("a folder that is no repository: refused, exit 2", "must", c == 2 and "nothing found" not in o.lower() and "Traceback" not in o, (c, o))
d = repo(); w = os.path.join(t, "linked"); g(d, "worktree", "add", "-q", "-b", "side", w); s = commit(w, "x", files={"b.txt": "zebracorp\n"}); found("from a linked worktree: the words of the main checkout", "must", w, s, "b.txt")
def names(p):
    try: return "leak_scan.py" in open(os.path.join(W, p), encoding="utf-8").read()
    except OSError: return False
check("the release page, the update skill and AGENTS.md name the command", "must", all(names(p) for p in ("docs/operations/release.md", ".claude/skills/kiss-check-update/SKILL.md", "AGENTS.md")))
d = repo("zebracorp\n\n\n# c\n"); commit(d, "x"); c, o = scan(d); check("blank lines in the words file match nothing", "deep", c == 0, (c, o))
d = repo("zebracorp\r\n10\\.9\r\n"); s = commit(d, "x", files={"b.txt": "zebracorp\n"}); found("a words file with CRLF line ends", "deep", d, s, "b.txt")
d = repo(); s = commit(d, "x", files={"my file é.txt": "zebracorp\n"}); c, o = scan(d); check("a file name with a space and an accent", "deep", c == 1 and s[:7] in o and "my file" in o, (c, o))
d = repo(); s = commit(d, "x", files={"é-zebracorp.txt": "x\n"}); c, o = scan(d); check("a word in a file name git would quote", "deep", c == 1, (c, o))
d = repo(); s = commit(d, "x", files={"b.bin": b"\x00\x01zebracorp\x00\xff"}); c, o = scan(d); check("a word inside a binary file", "deep", c == 1, (c, o))
d = repo(); s = commit(d, "x", files={"b.txt": "caf\xe9 zebracorp\n".encode("latin-1")}); c, o = scan(d); check("a file that is no UTF-8", "deep", c == 1 and "Traceback" not in o, (c, o))
d = repo(); g(d, "checkout", "-q", "-b", "side"); s = commit(d, "x", files={"b.txt": "zebracorp\n"}); os.remove(os.path.join(d, "b.txt")); commit(d, "y"); g(d, "checkout", "-q", "main"); commit(d, "m", files={"c.txt": "c\n"}); g(d, "merge", "-q", "--no-ff", "-m", "merge", "side"); found("a word in a side branch that was merged", "deep", d, s, "b.txt")
d = repo(); g(d, "checkout", "-q", "-b", "side"); commit(d, "s", files={"c.txt": "1\n"}); g(d, "checkout", "-q", "main"); commit(d, "m", files={"d.txt": "1\n"}); g(d, "merge", "-q", "--no-ff", "--no-commit", "side"); s = commit(d, "merge", files={"e.txt": "zebracorp\n"}); os.remove(os.path.join(d, "e.txt")); commit(d, "z"); found("a word that only a merge commit adds", "deep", d, s, "e.txt")
d = repo(); s = commit(d, "x", files={"LICENSE": "zebracorp\n"}); found("a word in LICENSE", "deep", d, s, "LICENSE")
d = repo(); s = commit(d, "x", files={"-x.txt": "zebracorp\n"}); c, o = scan(d); check("a file name that starts with a dash", "deep", c == 1, (c, o))
shutil.rmtree(t, ignore_errors=True)
print(json.dumps(out))
