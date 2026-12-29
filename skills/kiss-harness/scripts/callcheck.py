#!/usr/bin/env python3
"""callcheck: run cgcallers on every function or method a diff removes, renames or gives a new signature.

    python3 -I callcheck.py [-p W] --cached          the staged diff (before a commit)
    python3 -I callcheck.py [-p W] <base>..<head>    a commit range (the controller, at each stop)
    python3 -I callcheck.py --selftest

It compares the definitions of each changed file in Python, JS/TS, Swift, Go, Rust, Java, Kotlin, Ruby, PHP, C# or
C/C++ on both sides of the diff (Python by its AST, JS/TS by a pattern for `function f(`, `f = (...) =>` and a method
`f(...) {`, the others by a generic pattern). For each name it prints the cgcallers block of that file's definition,
from one cgcallers pass in this process for the whole diff; for a name no definition holds any more (removed, renamed)
it prints the word hits cgcallers' search finds in the tracked files of that language. A name removed from one file and
defined in another file of the diff prints one `moved: NAME OLD -> NEW` line and the word hits that still reach it
through OLD, in place of its cgcallers block. A re-signed function defined in a test file shows its `[grep only]` lines in
other files as one count line (namesakes of a test helper; `cgcallers NAME` lists them), and one that is removed, renamed or
moved does so past 20 such lines (`git grep -nw NAME` lists them), but not a function in Python or JS/TS. The count line counts the names checked and the caller lines to read. After it, a diff
with any other code file prints a "language not covered" line that names those files. Each name gets 120 s; past it,
it prints `callcheck: <name>: stopped after 120 s, not compared: run cgcallers by hand` and goes on with the next name.
"""
import ast
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cgcallers  # noqa: E402  (the word search and the marks are cgcallers' own)
from tickets import CODE, JS  # noqa: E402  (the one list of code file types)

PY = (".py",)
# shortcut: a JS/TS signature is read from one line; a parameter list over several lines is not compared
JS_DEF = [re.compile(p, re.M) for p in (
    r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*(\w+)\s*(?:<[^>]*>)?\s*\(([^)]*)\)",
    r"^\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s+)?(?:function\b[^(]*)?\(([^)]*)\)",
    r"^[ \t]+(?:(?:public|private|protected|static|async|override|readonly)\s+)*(\w+)\s*(?:<[^>]*>)?\s*\(([^()]*)\)\s*(?::\s*[^{;]+)?\{")]
# the words the bare-word form (JS_DEF[2]) must not read as a name; TYPED_DEF has a type word before the name, so it is not tested
NOT_NAMES = {"if", "for", "while", "switch", "catch", "function", "return", "constructor"}
# a statement's keyword in this file type, which cannot be a function's name there; elsewhere the same word can
NOT_NAMES_IN = {".cs": {"lock", "fixed", "using", "foreach"}, ".java": {"synchronized", "try"}}
# shortcut: a generic pattern, not a parser: of two overloads only the first is compared, a parenthesis nested two deep ends
# the match, a function a macro makes is not seen, a return type's change is compared only in Python (the compiler of a typed language names each caller it breaks), a Swift `init`'s callers write the
# type's name, so its word search finds none, and a prose line or a C++ or Java local variable (`Widget w(parent);`) that
# reads like a declaration can give a false name (also JS `with (x) {`, C# `unsafe fixed (...) {`; a TS `catch(fn) {` method gives no name); use a language's parser when a project's stops miss real names.
PARAMS = r"\s*\(((?:[^()]|\([^()]*\))*)\)"
WORDS = r"^[ \t]*(?:[\w@()\"]+[ \t]+)*?"
KEYWORD_DEF = re.compile(WORDS + r"(?:func|fn|fun|function)[ \t]+(?:\([^)]*\)\s*)?(?:<[^>]*>\s*)?(?:[\w<>?,]+\.)?&?(\w+)\s*(?:<[^(]*>)?" + PARAMS, re.M)
PHP_DEF = re.compile(WORDS + r"function[ \t]+&?(\w+)\s*" + PARAMS, re.M)   # no receiver: `function ($a) use ($b)` is a closure
SWIFT_INIT = re.compile(r"^[ \t]*(?:[\w@()]+[ \t]+)*?(init)[?!]?\s*(?:<[^(]*>)?" + PARAMS, re.M)
RUBY_DEF = re.compile(r"^[ \t]*(?:\w+[ \t]+)*?def[ \t]+(?:self\.)?(\w+[?!=]?)[ \t]*\(?((?<=\()[^)\n#]*|(?!=)[^)\n;#]+|)", re.M)
TYPED_DEF = re.compile(r"^[ \t]*(?!(?:return|new|throw|else|case|await|yield|delete|goto|assert|do|in|using|typedef|co_return|co_await|co_yield)\b)"
                       r"(?:[\w\[@](?:[\w:<>,\[\].?~]|[*&]+(?=[>,]))*[ \t*&]+)+(?:\w+::)*(~?\w+)" + PARAMS
                       + r"\s*(?:const\b\s*|noexcept\b\s*|override\b\s*|final\b\s*)*(?:throws\s+[\w., ]+)?\s*(?:\{|=>|:|;|$)", re.M)
C_FAMILY = (".c", ".h", ".cc", ".cpp", ".hpp")
JVM_FAMILY = (".java", ".kt", ".kts")
OTHER_DEF = {".swift": (KEYWORD_DEF, SWIFT_INIT), ".go": (KEYWORD_DEF,), ".rs": (KEYWORD_DEF,), ".kt": (KEYWORD_DEF,), ".kts": (KEYWORD_DEF,),
             ".php": (PHP_DEF,), ".rb": (RUBY_DEF,),
             **{e: (TYPED_DEF, JS_DEF[2]) for e in (".java", ".cs") + C_FAMILY}}
COMPARED = PY + JS + tuple(OTHER_DEF)
# D13: each name's time; shortcut: cgcallers' pass and the word search are each held to it, not their sum, and the one
# codegraph sync before the names is not held; hold the sum when one name's two parts together often pass it
LIMIT = 120


def git(W, *args, missing_ok=False):
    """git's stdout; a failure stops with git's own words (missing_ok: a path absent on one side gives "")."""
    p = subprocess.run(["git", "-C", W] + list(args), capture_output=True, text=True, errors="surrogateescape")   # -z: a name's raw bytes
    if p.returncode and not missing_ok:
        sys.exit("callcheck: git %s failed: %s" % (" ".join(args), p.stderr.strip()))
    return p.stdout if p.returncode == 0 else ""


def defs(src, path):
    """{name: signature} of the functions and methods in a source; a method is Class.name."""
    out = {}
    if path.endswith(PY):
        # shortcut: a .py with bad bytes and no coding line reads as a file that does not parse, so its names are not compared; decode by a fallback when a project needs it
        try:
            tree = ast.parse(src.encode("utf-8", "surrogateescape"))
        except (SyntaxError, ValueError):
            return out

        def walk(node, prefix):
            for n in ast.iter_child_nodes(node):
                if isinstance(n, ast.ClassDef):
                    walk(n, prefix + n.name + ".")
                elif isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    out[prefix + n.name] = "(%s)" % ast.unparse(n.args) + (" -> " + ast.unparse(n.returns) if n.returns else "")
                    walk(n, prefix + n.name + ".")
        walk(tree, "")
        return out
    suffix = os.path.splitext(path)[1]
    for rx in OTHER_DEF.get(suffix, JS_DEF):
        for m in rx.finditer(src):
            if rx is not JS_DEF[2] or m.group(1) not in NOT_NAMES | NOT_NAMES_IN.get(suffix, set()):
                out.setdefault(m.group(1), "(%s)" % " ".join(m.group(2).split()))
    return out


def changes(W, spec):
    """([(kind, name, file, note)] for each removed, renamed, moved (note: the new file) or re-signed function in the
    diff, [the code files of the diff in a language not compared])."""
    cached = spec == "--cached"
    base, head = ("HEAD", "") if cached else spec.split("..", 1)
    diff = git(W, "diff", "-z", "--name-status", "-M", *(["--cached"] if cached else [base, head])).split("\0")[:-1]   # -z: no quoted names
    out, other, added_in, removed_sig = [], [], {}, {}
    while diff:
        status, old = diff.pop(0), diff.pop(0)
        new = diff.pop(0) if status[0] in "RC" else old
        if not old.endswith(COMPARED) and os.path.splitext(new)[1] in CODE and not new.endswith(COMPARED):
            other.append(new)
        if not old.endswith(COMPARED):
            continue
        before = {} if status.startswith("A") else defs(git(W, "show", "%s:%s" % (base, old), missing_ok=True), old)
        after = {} if status.startswith("D") else defs(git(W, "show", "%s:%s" % (head, new), missing_ok=True), new)
        added = {n: s for n, s in after.items() if n not in before}
        for n, s in added.items():
            added_in.setdefault(n, (new, s))
        for name, sig in before.items():
            if name in after:
                if after[name] != sig:
                    out.append(("signature", name, new, "%s -> %s" % (sig, after[name])))
                continue
            twin = [n for n, s in added.items() if s == sig and n.rsplit(".", 1)[0:-1] == name.rsplit(".", 1)[0:-1]]
            out.append(("renamed", name, old, "to " + twin[0]) if len(twin) == 1 else ("removed", name, old, ""))
            removed_sig[name, old] = sig
    # moved: the same name and signature in another file; a new signature or an unrelated namesake stays removed (F10, F13)
    return [("moved", n, f, added_in[n][0]) if k == "removed" and added_in.get(n, ("", None))[1] == removed_sig[n, f] else (k, n, f, note)
            for k, n, f, note in out], other


def word_hits(W, name, path, clock=time.monotonic, limit=None):
    """The code lines that still name a function no definition holds, by cgcallers' own rules: the word search in
    its file and the files that import its module (any file for a method), with no namesake's def line; None when the
    search passes `limit` seconds on `clock`."""
    start = clock()
    suffix = os.path.splitext(path)[1]
    word, ext = name.rsplit(".", 1)[-1], next((g for g in (PY, JS, C_FAMILY, JVM_FAMILY) if suffix in g), (suffix,))
    lang = "python" if ext == PY else "typescript" if ext == JS else suffix
    mod, pkg = cgcallers.module_of(path), os.path.basename(os.path.dirname(path))
    wanted = {"mod:" + mod, "name:" + mod, "imp:" + pkg, "from:%s:%s" % (pkg, word)}
    method = "." in name
    rows = []
    for f in git(W, "ls-files", "-z").split("\0"):
        if f.endswith(ext):
            if limit is not None and clock() - start > limit:
                return None
            try:
                src = cgcallers.read_file(os.path.join(W, f))
            except OSError:
                continue
            if f != path and not method and ext in (PY, JS) and not wanted & cgcallers.imported(src, lang):
                continue
            body = src.splitlines()
            for ln in cgcallers.word_lines(src, lang, word):
                line = body[ln - 1].strip()
                if not re.search(r"\b(def|function|func|fun|fn)\s*\*?\s*%s\b" % re.escape(word), line):
                    rows.append("[grep only] %s:%d  %s" % (f, ln, line[:110]))
    return rows


def is_test(path):
    """A test file (D13): a folder test, tests, __tests__ or spec, or a file test_*.py, *_test.*, *.test.* or *.spec.*;
    never conftest.py, which test files share."""
    parts = path.split("/")
    if parts[-1] == "conftest.py":
        return False
    return bool({"test", "tests", "__tests__", "spec"} & set(parts[:-1])) or bool(
        re.fullmatch(r"test_.*\.py|.+_test\.[^.]+|.+\.(?:test|spec)\.[^.]+", parts[-1]))


FEW = 20   # a removed or moved test helper: up to this many lines in other files are all printed, because one can be a real caller


def fold(text, name, path, gone=False):
    """D13: a re-signed test helper's `[grep only]` lines in other files are its namesakes' callers: one count line. Those of a
    removed or moved one (gone) are its own callers or namesakes: one count line past FEW, but not for a Python or JS function,
    whose lines come only from files that import its module."""
    if gone and path.endswith(PY + JS) and "." not in name:
        return text
    keep, folded = [], 0
    for line in text.splitlines():
        m = re.match(r"\[grep only\] (.+?):\d+  ", line)
        if m and m.group(1) != path:
            folded += 1
        else:
            keep.append(line)
    if gone and folded <= FEW:
        return text
    if folded:
        keep.append("[grep only] %d more lines in other files " % folded + (
            "(a test helper that is gone: its own callers or namesakes): `git grep -nw %s` lists them" % name.rsplit(".", 1)[-1] if gone
            else "(namesakes of a test helper): run `cgcallers %s` for the full list" % name))
    return "\n".join(keep)


def check(W, spec, callers=None, clock=time.monotonic, limit=LIMIT):
    """callers(W, [(name, file)]) is cgcallers' one pass: (a refusal, the sync line, [a text per target], [notes]).
    Each name gets `limit` seconds on `clock`; past it, its STOP line, and the next name goes on."""
    callers = callers or (lambda W_, t: cgcallers.many(W_, t, clock=clock, limit=limit))
    hits = lambda name, path: (lambda rows: [cgcallers.STOP % (name, limit)] if rows is None else rows)(word_hits(W, name, path, clock, limit))
    found, other = changes(W, spec)
    asked = [(name, path) for kind, name, path, note in found if kind != "moved"]
    refusal, said, texts, notes = callers(W, asked) if asked else ("", "", [], [])
    texts = iter(texts or ["[cgcallers failed] " + refusal] * len(asked))   # a refusal is a line to read, never 0
    lines = [said] if said else []
    for kind, name, path, note in found:
        if kind == "moved":
            left = "\n".join(hits(name, path))
            left = fold(left, name, path, gone=True) if is_test(path) else left
            lines.append("\nmoved: %s %s -> %s" % (name, path, note) + ("\n" + left if left else ""))
            continue
        lines.append("\n== %s: %s (%s)%s" % (kind, name, path, " " + note if note else ""))
        text = next(texts)
        if kind != "signature" and ("no definition named" in text or "matches file" in text):   # none left in this file
            text = text.rstrip() + "\n" + "\n".join(["word search (no definition holds %s any more):" % name] + hits(name, path))
        if is_test(path):
            text = fold(text, name, path, gone=kind != "signature")
        lines.append(text.rstrip())
    lines += notes
    to_read = sum(l.startswith("[") or l.endswith("run cgcallers by hand") for t in lines for l in t.splitlines())   # a stop line is read too
    lines.append("\ncallcheck: %d names checked (removed, renamed or re-signed), %d caller lines to read" % (len(found), to_read))
    if other:
        lines.append("callcheck: language not covered, not compared: %s; run cgcallers by hand on what they remove or re-sign" % ", ".join(other))
    return "\n".join(lines)


def selftest():
    import tempfile
    with tempfile.TemporaryDirectory() as W:
        g = lambda *a: subprocess.run(["git", "-C", W] + list(a), check=True, capture_output=True)
        g("init", "-q")
        g("config", "user.name", "t")
        g("config", "user.email", "t@t")
        files = {"a.py": "def gone():\n    return 1\n\n\ndef old_name(x):\n    return x\n\n\ndef resigned(a):\n    return a\n\n\n"
                         "def same():\n    return 0\n\n\nclass K:\n    def ack(self):\n        return 1\n\n\n"
                         "class L:\n    def ack(self):\n        return 2\n",
                 "f.py": "def g(o):\n    return o.ack()\n",
                 "b.py": "from a import gone, same\n\n\ndef use():\n    return gone() + same()  # gone\n",
                 "c.ts": "export function gone2(n: number) {\n  return n\n}\n",
                 "d.py": "def gone():\n    return 2\n",                         # a namesake: its def is no caller
                 "e.py": "def other():\n    return gone()\n"}                    # no import of a: not this function's
        for f, body in files.items():
            with open(os.path.join(W, f), "w") as fh:
                fh.write(body)
        g("add", ".")
        g("commit", "-qm", "one")
        with open(os.path.join(W, "a.py"), "w") as fh:
            fh.write("def new_name(x):\n    return x\n\n\ndef resigned(a, b):\n    return a\n\n\ndef same():\n    return 0\n\n\n"
                     "class L:\n    def ack(self):\n        return 2\n")
        with open(os.path.join(W, "c.ts"), "w") as fh:
            fh.write("export const keep = 1\n")
        g("add", ".")
        asked = []

        def fake(W_, name, path):
            asked.append((name, path))
            if name in ("gone", "K.ack"):       # a namesake left: codegraph shows the other definitions instead
                return ('codegraph: no definition of "%s" matches file "a.py" — showing all definitions instead.\n'
                        "definition  d.py:1  function gone" % name)
            return ("codegraph: no definition named %s" % name if name in ("gone2", "old_name")
                    else "definition  %s:1  function %s\n[both     ] x.py:9  f  %s()" % (path, name, name))

        for spec in ("--cached", None):
            if spec is None:
                g("commit", "-qm", "two")
                spec = "HEAD~1..HEAD"
            asked.clear()
            out = check(W, spec, per_name(fake))
            assert sorted(asked) == [("K.ack", "a.py"), ("gone", "a.py"), ("gone2", "c.ts"), ("old_name", "a.py"),
                                     ("resigned", "a.py")], asked
            assert "== removed: gone (a.py)" in out and "== renamed: old_name (a.py) to new_name" in out, out
            assert "== signature: resigned (a.py) (a) -> (a, b)" in out and "== removed: gone2 (c.ts)" in out, out
            assert "same" not in [n for n, p in asked], asked                      # an unchanged function: no block
            assert "[grep only] b.py:5  return gone() + same()  # gone" in out, out  # a caller of a removed function
            assert "b.py:1" in out, out                                               # its import line
            assert "[grep only] d.py" not in out and "e.py" not in out, out           # R13: a namesake's def; R1: no import
            assert "[grep only] f.py:2  return o.ack()" in out and "[grep only] a.py" not in out, out   # a method: any file
            assert out.splitlines()[-1] == "callcheck: 5 names checked (removed, renamed or re-signed), 4 caller lines to read", out
            assert "\nword search (no definition holds gone2 any more):" in out, out   # F12: the header starts its own line
        refused = check(W, "HEAD~1..HEAD", lambda W_, t: ("callcheck: wrong or missing index for W", "", [], []))
        assert refused.count("[cgcallers failed] callcheck: wrong or missing index for W") == 5, refused   # F11: no index
        assert refused.splitlines()[-1].endswith("5 caller lines to read"), refused
        try:                                                                          # R2: a bad range stops with git's words
            check(W, "nosuch..HEAD", per_name(fake))
            raise AssertionError("a bad range must stop")
        except SystemExit as e:
            assert "nosuch" in str(e), e
    selftest_one_pass()
    selftest_moved()
    selftest_moved_resigned()
    selftest_limit()
    selftest_real_process()
    selftest_languages()
    print("callcheck selftest ok")
    return 0


def per_name(fake):
    """A callers function for check() from a fake cgcallers of one (W, name, path)."""
    return lambda W, targets: ("", "codegraph sync: Already up to date", [fake(W, n, p) for n, p in targets], [])


def repo(before, after):
    """A scratch git repo with `before` committed and `after` staged (a None text deletes); the caller removes it."""
    import tempfile
    W = tempfile.mkdtemp()
    g = lambda *a: subprocess.run(["git", "-C", W] + list(a), check=True, capture_output=True)
    g("init", "-q"), g("config", "user.name", "t"), g("config", "user.email", "t@example.com")
    for files in (before, after):
        for f, body in files.items():
            if body is None:
                os.remove(os.path.join(W, f))
            else:
                os.makedirs(os.path.dirname(os.path.join(W, f)), exist_ok=True)
                with open(os.path.join(W, f), "w") as fh:
                    fh.write(body)
        g("add", "-A")
        if files is before:
            g("commit", "-qm", "x")
    return W


def selftest_one_pass():
    """5 names removed from 5 files: one status, sync and files read and one language server for all of them; a
    failure of one target leaves the others' blocks."""
    import shutil, tempfile
    W = repo({"m%d.py" % i: "def f%d():\n    return %d\n" % (i, i) for i in range(5)} | {"keep.py": "def keep():\n    return 0\n"},
             {"m%d.py" % i: "X = %d\n" % i for i in range(5)})
    count = tempfile.mktemp()
    calls, timeouts = [], []

    def fake_cg(args, timeout=None):
        calls.append(args[0])
        if timeout is not None:
            timeouts.append(timeout)
        if args[0] == "callers" and args[-1] == "f2" and "slow f2" in calls:
            raise subprocess.TimeoutExpired(args, timeout)
        if args[0] == "status":
            return json.dumps({"initialized": True, "projectPath": W, "worktreeMismatch": None})
        if args[0] == "sync":
            return "Already up to date\n"
        if args[0] == "files":
            return json.dumps([{"path": f, "language": "python"} for f in ["keep.py"] + ["m%d.py" % i for i in range(5)]])
        if args[-1] == "f3" and "boom" in calls:
            raise RuntimeError("it broke")
        # a namesake in keep.py: codegraph shows it instead of the file's own, gone, definition
        kind = "method" if "method " + args[-1] in calls else "function"           # a method: every file is scanned
        return json.dumps({"definitions": [{"definition": {"name": args[-1], "kind": kind, "filePath": "keep.py", "startLine": 1,
                                                           "language": "python"}, "callers": [], "edges": []}],
                           "filteredOut": True, "note": "no definition of %s matches file" % args[-1]})
    server = {"python": [sys.executable, "-c", "open(%r, 'a').write('x')\n" % count + cgcallers.FAKE_LSP, "[]"]}
    try:
        out = check(W, "--cached", lambda W_, t: cgcallers.many(W_, t, cg=fake_cg, servers=server))
        assert [calls.count(c) for c in ("status", "sync", "files", "callers")] == [1, 1, 1, 5], calls
        assert open(count).read() == "x", "the language server started more than once"
        assert out.count("definition  keep.py:1  function f") == 5 and "LSP" not in out, out
        # the one LSP deadline for the whole diff: the timed-out note names each definition with no answer (a fake clock)
        once = cgcallers.FAKE_LSP.replace('    elif m.get("method") == "textDocument/references":\n',
                                          '    elif m.get("method") == "textDocument/references" and not globals().get("said"):\n        said = True\n')
        tick = iter(range(0, 10 ** 6, 5)).__next__                                # 5 s per look at the clock
        out = check(W, "--cached", lambda W_, t: cgcallers.many(W_, t, cg=fake_cg, servers={"python": [sys.executable, "-c", once, "[]"]}, clock=tick))
        assert "\nLSP: timed out; no answer for: f1 (keep.py:1), f2 (keep.py:1), f3 (keep.py:1), f4 (keep.py:1)\n" in out, out
        calls[:] = ["boom"]
        out = check(W, "--cached", lambda W_, t: cgcallers.many(W_, t, cg=fake_cg, servers={}))
        block = out[out.index("== removed: f3"):out.index("== removed: f4")]
        assert "[cgcallers failed] RuntimeError: it broke" in block and "definition" not in block, out
        assert out.count("definition  keep.py:1  function f") == 4, out           # the other targets' blocks still print
        # D13 in cgcallers' pass: a method's scan of every file passes 120 s (30 s per look: the callers and files calls
        # look too); the next name still prints
        calls[:] = ["method f2"]
        tick = iter(range(0, 10 ** 6, 30)).__next__
        out = check(W, "--cached", lambda W_, t: cgcallers.many(W_, t, cg=fake_cg, servers={}, clock=tick, limit=120))
        block = out[out.index("== removed: f2"):out.index("== removed: f3")]
        assert "callcheck: f2: stopped after 120 s, not compared: run cgcallers by hand" in block and "definition  keep" not in block, out
        assert out.count("definition  keep.py:1  function f") == 4, out
        # F2: a name's codegraph call runs with the time that name has left; a timeout gives its stop line, the next goes on
        calls[:], timeouts[:] = ["slow f2"], []
        tick = iter(range(0, 10 ** 6, 30)).__next__
        out = check(W, "--cached", lambda W_, t: cgcallers.many(W_, t, cg=fake_cg, servers={}, clock=tick, limit=120))
        block = out[out.index("== removed: f2"):out.index("== removed: f3")]
        assert "callcheck: f2: stopped after 120 s, not compared: run cgcallers by hand" in block and "definition  keep" not in block, out
        assert out.count("definition  keep.py:1  function f") == 4, out
        assert timeouts and all(0 < s <= 120 for s in timeouts) and calls.count("sync") == 1, timeouts
    finally:
        shutil.rmtree(W)
        os.path.exists(count) and os.remove(count)


def selftest_limit():
    """D13: a name past 120 s on the clock prints its stop line, and the next name is still checked; a name under the
    limit prints the same lines as with no limit. A fake clock: 50 s per look."""
    import shutil
    W = repo({"a.py": "def slow():\n    return 1\n", "b.py": "from a import slow\nslow()\n", "c.py": "from a import slow\nslow()\n",
              "d.py": "from a import slow\nslow()\n", "z.ts": "export function quick(n: number) {\n  return n\n}\nquick(1)\n"},
             {"a.py": "X = 1\n", "z.ts": "export const keep = 1\nquick(1)\n"})
    gone = per_name(lambda W_, n, p: "codegraph: no definition named %s" % n)
    stop = "callcheck: %s: stopped after 120 s, not compared: run cgcallers by hand"
    try:
        tick = iter(range(0, 10 ** 6, 50)).__next__
        out = check(W, "--cached", gone, clock=tick)
        assert stop % "slow" in out.splitlines() and stop % "quick" not in out, out       # 4 .py files: past 120 s
        assert "[grep only] b.py" not in out, out
        quick = out[out.index("== removed: quick"):].split("\ncallcheck:")[0]
        assert "[grep only] z.ts:2  quick(1)" in quick, out                               # the next name: checked and printed
        free = check(W, "--cached", gone, clock=tick, limit=None)
        assert quick == free[free.index("== removed: quick"):].split("\ncallcheck:")[0], (quick, free)   # under the limit: as before
        assert "[grep only] b.py:2  slow()" in free and "stopped after" not in free, free
    finally:
        shutil.rmtree(W)


def selftest_real_process():
    """D13 with a real process: a stub `codegraph` first on PATH sleeps 30 s for `slow`; for `enclosing` it prints at once
    the output of a real `codegraph callers -p <W> -j -l 2000 enclosing` (CodeGraph 1.6.6, run 12's worktree; one caller
    and one edge kept). With a limit of 2 s, slow prints D13's stop line, enclosing is checked and printed, under 15 s."""
    import shutil, tempfile
    real = {"symbol": "enclosing", "filteredOut": False, "definitions": [{
        "definition": {"name": "enclosing", "kind": "function", "filePath": "skills/kiss-harness/scripts/cgcallers.py", "startLine": 66,
                       "id": "function:84c85ff365cf906d479239fdc45515ec", "qualifiedName": "enclosing", "language": "python"},
        "roots": ["function:84c85ff365cf906d479239fdc45515ec"],
        "callers": [{"id": "function:2df807abe81733f71eacf8dbded24d24", "name": "many", "kind": "function",
                     "filePath": "skills/kiss-harness/scripts/cgcallers.py", "startLine": 391, "relationships": ["calls"],
                     "lines": [497, 519], "recursive": False}],
        "edges": [{"source": "function:2df807abe81733f71eacf8dbded24d24", "target": "function:84c85ff365cf906d479239fdc45515ec",
                   "kind": "calls", "metadata": {"confidence": 0.9, "resolvedBy": "exact-match", "refName": "enclosing"},
                   "line": 497, "column": 61, "provenance": None}], "total": 2, "limit": 2000, "truncated": False}],
        "total": 2, "limit": 2000, "truncated": False}
    W = repo({"s.py": "def slow():\n    return 1\n", "q.py": "def enclosing():\n    return 2\n"}, {"s.py": "X = 1\n", "q.py": "Y = 2\n"})
    bin_ = tempfile.mkdtemp()
    with open(os.path.join(bin_, "enclosing.json"), "w") as f:
        json.dump(real, f)
    with open(os.path.join(bin_, "codegraph"), "w") as f:      # exec: the timeout kills the sleep itself, no child holds the pipe
        f.write('#!/bin/sh\ncase "$1" in\n'
                'status) printf \'{"initialized": true, "projectPath": "%s", "worktreeMismatch": null}\' "$3" ;;\n'
                'sync) echo "Already up to date" ;;\nfiles) echo "[]" ;;\n'
                'callers) for a; do last=$a; done\n  [ "$last" = slow ] && exec sleep 30\n  cat "$(dirname "$0")/$last.json" ;;\nesac\n')
    os.chmod(os.path.join(bin_, "codegraph"), 0o755)
    path = os.environ.get("PATH", "")
    os.environ["PATH"] = bin_ + os.pathsep + path
    try:
        began = time.monotonic()
        out = check(W, "--cached", lambda W_, t: cgcallers.many(W_, t, servers={}, limit=2), limit=2)
        took = time.monotonic() - began
        assert cgcallers.STOP % ("slow", 2) in out.splitlines(), out
        block = out[out.index("== removed: enclosing"):]
        assert "definition  skills/kiss-harness/scripts/cgcallers.py:66  function enclosing" in block, out
        assert "[cg only  ] skills/kiss-harness/scripts/cgcallers.py:497  many" in block, out
        assert took < 15, took                                  # a backstop: the guard is the stop line
    finally:
        os.environ["PATH"] = path
        shutil.rmtree(W), shutil.rmtree(bin_)


def selftest_moved():
    """A name removed from one file and defined in another prints one `moved:` line and each file that still reaches
    it through the old module, by every import form cgcallers reads; no cgcallers block for it."""
    import shutil
    old = "def keep():\n    return 0\n\n\ndef gone_x():\n    return 1\n\n\n" + "".join(
        "def mv_%s():\n    return 1\n\n\n" % c for c in "abcde")
    users = {"u1.py": "from old import mv_a, gone_x\n\n\ndef u():\n    return mv_a() + gone_x()\n",
             "u2.py": "import old\n\n\ndef u():\n    return old.mv_b()\n",
             "u3.py": "import old as O\n\n\ndef u():\n    return O.mv_c()\n",
             "u4.py": "import importlib\nm = importlib.import_module(\"old\")\nm.mv_d()\n",
             "u5.py": "from old import mv_e\nmv_e()\n"}
    W = repo(dict(users, **{"old.py": old}),
             {"old.py": "def keep():\n    return 0\n", "new.py": "".join("def mv_%s():\n    return 1\n\n\n" % c for c in "abcde"),
              "u5.py": "from new import mv_e\nmv_e()\n"})                       # u5 follows the move
    asked = []
    try:
        out = check(W, "--cached", per_name(lambda W_, n, p: asked.append(n) or "codegraph: no definition named %s" % n))
        assert asked == ["gone_x"], (asked, out)                                  # a moved name gets no cgcallers block
        for c, user, line in (("a", "u1.py:1", "from old import mv_a, gone_x"), ("a", "u1.py:5", "return mv_a() + gone_x()"),
                              ("b", "u2.py:5", "return old.mv_b()"), ("c", "u3.py:5", "return O.mv_c()"), ("d", "u4.py:3", "m.mv_d()")):
            assert out.count("\nmoved: mv_%s old.py -> new.py\n" % c) == 1, (c, out)
            block = out[out.index("moved: mv_%s " % c):].split("\n\n")[0]
            assert "[grep only] %s  %s" % (user, line) in block, (c, block)
        assert "moved: mv_e old.py -> new.py" in out and "u5.py" not in out, out  # an importer that follows the move: none
        assert "== removed: mv_" not in out and "== removed: gone_x (old.py)" in out, out
        assert "[grep only] u1.py:5  return mv_a() + gone_x()" in out[out.index("== removed: gone_x"):], out   # its word hits, as before
    finally:
        shutil.rmtree(W)


def selftest_moved_resigned():
    """F10, F13: a name is moved only when its new definition keeps the removed one's signature; else it is removed."""
    import shutil
    W = repo({"old.py": "def calc(x):\n    return x\n\n\ndef helper():\n    return 1\n", "user.py": "from old import calc\ncalc(1)\n"},
             {"old.py": "X = 1\n", "new.py": "def calc(x, y):\n    return x + y\n", "user.py": "from new import calc\ncalc(1)\n",
              "other.py": "def helper(q):\n    return q\n"})
    asked = []

    def fake(W_, n, p):
        asked.append(n)
        return ('codegraph: no definition of "%s" matches file "old.py" — showing all definitions instead.\n' % n
                + ("definition  new.py:1  function calc\n[both     ] user.py:2  user.py  calc(1)" if n == "calc"
                   else "definition  other.py:1  function helper"))
    try:
        out = check(W, "--cached", per_name(fake))
        assert sorted(asked) == ["calc", "helper"], (asked, out)
        assert "== removed: calc (old.py)" in out and "[both     ] user.py:2  user.py  calc(1)" in out, out   # its broken caller
        assert "== removed: helper (old.py)" in out and "\nmoved:" not in out, out                            # an unrelated namesake
    finally:
        shutil.rmtree(W)


def selftest_languages():
    """Other languages, the not-covered line and the JS method read, on a scratch repo with a fake cgcallers."""
    import tempfile
    # every keyword form a body holds: a name from one of them shows up as a removed name
    body = ("    if (a) {\n    for (a) {\n    switch (a) {\n    catch (a) {\n    while (a) {\n    return other(a);\n"
            "    return other(a)\n    else if (a) {\n    } else if (a) {\n    } catch (a) {\n    throw new Oops(a);\n"
            "    new Thing(a) {\n    other(a);\n    other(a)\n    let x = other(a);\n    // int notReal(int a) {\n")
    gone = {"g.go": ("func goneGo(a int) int {\n%s}\nfunc (s *Srv) goneMethod(b int) {\n}\n" % body, "goneGo goneMethod"),
            "r.rs": ("pub(crate) async fn gone_rust<T>(a: T) -> i32 {\n%s}\n" % body, "gone_rust"),
            "J.java": ("class J {\n  public static int goneJava(int a) throws Oops {\n%s  }\n}\n" % body, "goneJava"),
            "k.kt": ("suspend fun <T> String.goneKotlin(a: T): Int {\n%s}\n" % body, "goneKotlin"),
            "o.rb": ("class O\n  def self.gone_ruby?(a, b)\n    if (a)\n    end\n    return other(a)\n    while (a)\n    end\n  end\n"
                     "  def gone_bare\n  end\nend\n", "gone_ruby? gone_bare"),
            "p.php": ("<?php\nclass P {\n  public static function gonePhp($a) {\n%s  }\n}\n" % body, "gonePhp"),
            "c.cs": ("class C {\n  public async Task<int> GoneSharp(int a)\n  {\n%s  }\n}\n" % body, "GoneSharp"),
            "v.cpp": ("std::vector<int> Klass::gone_cpp(int a) const {\n%s}\nstatic int gone_c(void)\n{\n}\n" % body, "gone_cpp gone_c")}
    swift = {"s.swift": ("class S {\n  init(name: String) {\n    self.init(a: 1)\n  }\n  func oldHelper(a: Int) -> Int {\n%s  }\n"
                         "  public func goodbye(to who: String, cb: () -> Void) -> String { who }\n"
                         "  private static func same<T>(\n    a: T\n  ) {\n  }\n}\n" % body,
                         "class S {\n  init(name: String, age: Int) {\n  }\n  public func goodbye(to who: String, cb: (Int) -> Void, loud: Bool) -> String { who }\n"
                         "  private static func same<T>(\n    a: T\n  ) {\n  }\n}\n")}
    js = {"w.js": ("describe('a', function () {\n  describe('b', function () {\n  })\n})\nclass W {\n  realMethod(x) {\n    return x\n  }\n}\n",
                   "class W {\n}\n")}

    def names(before, after, spec="HEAD~1..HEAD"):
        """(the names, the output) of a commit that turns `before` into `after`, each {file: text}; a None text deletes.
        With spec --cached the second change is staged, not committed."""
        with tempfile.TemporaryDirectory() as W:
            g = lambda *a: subprocess.run(["git", "-C", W] + list(a), check=True, capture_output=True)
            g("init", "-q"), g("config", "user.name", "t"), g("config", "user.email", "t@example.com")
            def put(files, commit=True):
                for f, body_ in files.items():
                    if body_ is None:
                        os.remove(os.path.join(W, f))
                    else:
                        with open(os.path.join(W, f), "wb" if isinstance(body_, bytes) else "w") as fh:
                            fh.write(body_)
                g("add", "-A")
                if commit:
                    g("commit", "-qm", "x", "--allow-empty")
            put(before)
            put(after, spec != "--cached")
            asked = []
            fake = lambda W_, name, path: asked.append(name) or "definition  %s:1  function %s" % (path, name)
            out = check(W, spec, per_name(fake))
            return asked, out

    asked, out = names({f: s[0] for f, s in swift.items()}, {f: s[1] for f, s in swift.items()})
    assert sorted(asked) == ["goodbye", "init", "oldHelper"], (asked, out)
    assert "== removed: oldHelper (s.swift)" in out and "== signature: init (s.swift) (name: String) -> (name: String, age: Int)" in out, out
    assert "== signature: goodbye (s.swift)" in out and out.splitlines()[-1].startswith("callcheck: 3 names checked"), out
    for f, (src, want) in gone.items():
        asked, out = names({f: src}, {f: "\n"})
        assert sorted(asked) == sorted(want.split()), (f, asked, out)
    asked, out = names({f: s[0] for f, s in js.items()}, {f: s[1] for f, s in js.items()})
    assert asked == ["realMethod"], (asked, out)                           # R12: describe('a', function () { is no method
    sw = {f: s[0] for f, s in swift.items()}
    words = "callcheck: language not covered, not compared: %s; run cgcallers by hand on what they remove or re-sign"
    asked, out = names(dict(sw, **{"run.sh": "a\n", "a.vue": "a\n", "n.md": "a\n", "d.xyz": "a\n", "z.py": "x = 1\n"}),
                       {"s.swift": swift["s.swift"][1], "run.sh": "b\n", "n.md": "b\n", "d.xyz": "b\n", "z.py": "x = 2\n", "a.vue": None})
    lines = out.splitlines()
    assert lines[-2].startswith("callcheck: 3 names checked") and lines[-1] == words % "a.vue, run.sh", out
    asked, out = names({"n.md": "a\n"}, {"n.md": "b\n"})
    assert asked == [] and out == "\ncallcheck: 0 names checked (removed, renamed or re-signed), 0 caller lines to read", out
    asked, out = names({"z.py": "def f():\n    return 1\n"}, {"z.py": "x = 1\n"})
    assert "not covered" not in out and asked == ["f"], out
    asked, out = names({"o.m": "a\n"}, {"o.m": "b\n"})                       # a code type no pattern covers is named
    assert asked == [] and out.splitlines()[-1] == words % "o.m", out
    asked, out = names({"p.hpp": "int gone_hpp(int a) {\n}\n", "s.kts": "fun goneKts(a: Int) {\n}\n"}, {"p.hpp": "\n", "s.kts": "\n"})
    assert sorted(asked) == ["goneKts", "gone_hpp"] and "not covered" not in out, out
    asked, out = names({"new.sh": "a\n"}, {"new2.sh": "a\n"})               # a new code file: nothing compared, so named
    assert out.splitlines()[-1] == words % "new2.sh", out
    # F22: a file name git would quote is compared or named, in a range and staged, also through a rename
    for spec in ("HEAD~1..HEAD", "--cached"):
        asked, out = names({"R\u00e9sum\u00e9.swift": "func goneU(a: Int) {\n}\n", "stuff \u00e9.sh": "a\n"},
                           {"R\u00e9sum\u00e9.swift": "\n", "stuff \u00e9.sh": "b\n"}, spec)
        assert asked == ["goneU"] and out.splitlines()[-1] == words % "stuff \u00e9.sh", (spec, asked, out)
    long_body = "func keep(a: Int) {\n}\n" * 20
    asked, out = names({"\u00e9 old.swift": long_body + "func goneR(a: Int) {\n}\n"}, {"\u00e9 old.swift": None, "\u00e9 new.swift": long_body})
    assert asked == ["goneR"] and "\u00e9 old.swift" in out and "R100" not in out, (asked, out)
    # F23: a line of factors with no spaces ends, in a fixed input; the pointer forms stay; 10 s is only a backstop (this takes under 0.2 s)
    for path, line in (("x.cpp", "*".join("m%d" % i for i in range(40))), ("x.java", "&".join("F%d" % i for i in range(40)))):
        code = "import sys; sys.path.insert(0, %r); import callcheck; assert callcheck.defs(%r, %r) == {}" % (HERE, "  " + line + ";\n", path)
        subprocess.run([sys.executable, "-I", "-c", code], check=True, timeout=10)
    pointers = {"int* a1(int a) {": "a1", "int *a2(int a) {": "a2", "char** a3(int a) {": "a3", "const std::vector<int>& a4(int a) const {": "a4",
                "std::vector<int*> a5(int a) {": "a5", "std::map<int*, char&> a6(int a) {": "a6", "Foo * a7(int a) {": "a7", "Foo& a8(int a) {": "a8",
                "Klass::Inner* Klass::a9(int a) {": "a9"}
    for line, name in pointers.items():
        assert list(defs(line + "\n}\n", "x.cpp")) == [name], line
    # D13: a re-signed helper in a test file: its [grep only] namesakes in other files fold into one count line;
    # the fake blocks copy cgcallers' real line form (`cgcallers.py selftest -p <repo>`, 4 Dec)
    def resigned(path, extra="", after="def helper(a, b):\n    return a\n"):
        other = "".join("[grep only] %s:3  test_x  helper(a)\n" % f for f in ("tests/test_b.py", "tests/test_c.py", "e2e/d_test.py"))
        block = ("definition  %s:1  function helper\n[both     ] %s:9  test_a  helper(1, 2)\n[grep only] %s:12  test_b  helper(3, 4)\n"
                 % (path, path, path) + other + extra + "1 codegraph callers; %d grep-only lines (0 outside tests): read each before you trust a count.\n"
                 % (4 + extra.count("[grep only]")))
        W = repo({path: "def helper(a):\n    return a\n"}, {path: after})
        try:
            return check(W, "--cached", per_name(lambda W_, n, p: block))
        finally:
            subprocess.run(["rm", "-rf", W], check=True)
    count = lambda out: int(re.search(r"(\d+) caller lines to read", out).group(1))
    fold = "[grep only] 3 more lines in other files (namesakes of a test helper): run `cgcallers helper` for the full list"
    out = resigned("tests/test_a.py")
    assert "[both     ] tests/test_a.py:9" in out and "[grep only] tests/test_a.py:12" in out and fold in out, out
    assert "tests/test_b.py" not in out and "e2e/d_test.py" not in out and count(out) == 3, out
    for marker in ("[lsp      ] src/run.py:4  main  helper(1, 2)", "[both     ] src/run.py:4  main  helper(1, 2)"):
        out = resigned("tests/test_a.py", marker + "\n")
        assert marker in out and fold in out and count(out) == 4, out          # a caller that is not grep-only stays
    for path, after in (("src/a.py", None), ("tests/conftest.py", None), ("tests/test_a.py", "x = 1\n")):   # the old true cases, as today:
        out = resigned(path, after=after) if after else resigned(path)                                 # a removed helper too
        assert all(f in out for f in ("tests/test_b.py:3", "tests/test_c.py:3", "e2e/d_test.py:3")) and "namesakes" not in out, out
        assert count(out) == 5, out
    # ... but a removed test helper with a common name folds too, once more than FEW lines are left in other files. Not in Python
    # and JS: their lines come only from files that import the helper's module, so they are its callers
    for more, folds in ((FEW - 3, False), (FEW - 2, True)):
        many = "".join("[grep only] e2e/f%d_test.py:3  test_x  helper(a)\n" % n for n in range(more))
        out = resigned("tests/a.rb", many, "x = 1\n")
        said = "[grep only] %d more lines in other files (a test helper that is gone: its own callers or namesakes): `git grep -nw helper` lists them" % (more + 3)
        assert (said in out, "tests/test_b.py:3" in out, count(out)) == ((True, False, 3) if folds else (False, True, more + 5)), out
        assert "[both     ] tests/a.rb:9" in out and "[grep only] tests/a.rb:12" in out, out                 # its own file stays
        for path in ("src/a.rb", "tests/test_a.py"):                                                         # the product; an import tells
            assert "namesakes" not in resigned(path, many, "x = 1\n"), path
    # ... and a moved one, whose word hits callcheck finds itself (a Rust file: no import tells a namesake)
    lines = {"tests/u%d.rs" % n: "fn t() { start(%d); }\n" % n for n in range(FEW + 1)}
    for old, folds in (("tests/a.rs", True), ("src/a.rs", False)):
        W = repo(dict(lines, **{old: "fn start(n: u8) {}\n"}), {old: "fn other() {}\n", "tests/common.rs": "fn start(n: u8) {}\n"})
        try:
            out = check(W, "--cached", per_name(lambda W_, n, p: "no block for a moved name"))
        finally:
            subprocess.run(["rm", "-rf", W], check=True)
        assert "\nmoved: start %s -> tests/common.rs\n" % old in out and count(out) == (1 if folds else FEW + 1), out
        assert ("`git grep -nw start` lists them" in out) == folds, out
    for path, test in (("tests/a.py", True), ("test/a.py", True), ("web/__tests__/a.ts", True), ("spec/a.rb", True),
                       ("test_a.py", True), ("a_test.go", True), ("a.test.ts", True), ("a.spec.js", True), ("conftest.py", False),
                       ("tests/conftest.py", False), ("src/a.py", False), ("testing/a.py", False), ("latest.py", False),
                       ("contest_a.py", False), ("a_tests.py", False), ("spec.py", False)):
        assert is_test(path) == test, path
    # a changed return annotation re-signs a Python function
    assert defs("def f(a) -> int:\n    return a\n", "a.py") == {"f": "(a) -> int"} and defs("def f(a):\n    return a\n", "a.py") == {"f": "(a)"}
    # F24: words before Ruby's def; F25: a closure's `use` is no name, and a Ruby body or a comment is no signature
    rb = "private def helper(a)\nend\nmodule_function def mf(a)\nend\npublic_class_method def self.pcm(b)\nend\n# def not_real(a)\n"
    assert defs(rb, "a.rb") == {"helper": "(a)", "mf": "(a)", "pcm": "(b)"}, defs(rb, "a.rb")
    assert defs("<?php\nreturn function ($a) use ($b) {\n};\n", "c.php") == {}, defs("<?php\nreturn function ($a) use ($b) {\n};\n", "c.php")
    asked, out = names({"b.rb": "def foo; 1; end\ndef bar # note one\nend\ndef baz(a) # one\nend\n"},
                       {"b.rb": "def foo; 2; end\ndef bar # note two\nend\ndef baz(a) # two\nend\n"})
    assert asked == [], (asked, out)
    # F401: a form with a keyword before the name is no statement, whatever the name; a bare word still is tested
    for path, line, name in (("a.rs", "fn with(&self) {", "with"), ("a.rs", "fn switch(&self) {", "switch"), ("a.swift", "func with(a: Int) {", "with"),
                             ("a.kt", "fun with(a: Int) {", "with"), ("a.rb", "def with(a)", "with"), ("a.rb", "def switch(a)", "switch"), ("a.rb", "def catch(a)", "catch"),
                             ("a.rb", "def for(a)", "for"), ("a.go", "func (o *O) with(a int) {", "with"), ("a.php", "public function with($a) {", "with"),
                             ("a.js", "function with(a) {", "with"), ("a.ts", "export const switch1 = (a) => {", "switch1")):
        assert list(defs(line + "\n}\n", path)) == [name], (path, line)
    for path in ("A.java", "a.cs", "a.cpp", "a.ts", "a.js"):
        for line in ("  if (x) {", "  else if (x) {", "  } else if (x) {", "  for (a; b; c) {", "  while (x) {", "  switch (x) {", "  catch (x) {"):
            assert defs(line + "\n}\n", path) == {}, (path, line)
    # F400: PHP's closure gives no name, and its methods named like statements are named
    for line, want in (("  return function ($a) use ($b) {", {}), ("  foreach ($a as $b) {", {}), ("  public function use($a) {", {"use": "($a)"}),
                       ("  public function foreach($a) {", {"foreach": "($a)"}), ("  public static function &byRef($a) {", {"byRef": "($a)"})):
        assert defs("<?php\n" + line + "\n}\n", "a.php") == want, line
    # F402: a Ruby signature with no parentheses reads past its first default; F403: Java's try-with-resources is no name
    asked, out = names({"d.rb": "def foo a = 1, b = 2\nend\n"}, {"d.rb": "def foo a = 1, c = 3, d = 4\nend\n"})
    assert asked == ["foo"] and "(a = 1, b = 2) -> (a = 1, c = 3, d = 4)" in out, out
    assert defs("  try (var x = y) {\n}\n", "T.java") == {}
    # F405: bad bytes in a real commit: a coding line gives the names, and the range's other names still print; with no coding line it reads as a file that does not parse
    asked, out = names({"lat.py": b"# -*- coding: latin-1 -*-\ndef gone_lat():\n    return '\xe9'\n", "no.py": b"def gone_no():\n    return '\xe9'\n",
                        "nul.py": b"def gone_nul():\n    return '\x00'\n\x00", "plain.py": "def plain_gone():\n    pass\n"},
                       {"lat.py": "x = 1\n", "no.py": "x = 1\n", "nul.py": "x = 1\n", "plain.py": "x = 1\n"})
    assert sorted(asked) == ["gone_lat", "plain_gone"], (asked, out)
    # F301: a word that is a keyword in one file type is a name in the others; each form both ways
    for path, line, name in (("a.swift", "func lock() {}", "lock"), ("a.rs", "fn lock(&self) {", "lock"), ("a.go", "func (m *M) lock() {", "lock"),
                             ("A.java", "public void lock() {", "lock"), ("a.cpp", "void lock(int a) {", "lock"), ("a.ts", "export function use(a: string) {", "use"),
                             ("a.js", "function fixed(a) {", "fixed"), ("a.kt", "fun use(a: Int) {", "use")):
        assert list(defs(line + "\n}\n", path)) == [name], (path, line)
    for path, line in (("a.cs", "  lock (x) {"), ("a.cs", "  fixed (x) {"), ("a.cs", "  using (x) {"), ("a.cs", "  foreach (x) {"), ("A.java", "  synchronized (x) {"),
                       ("a.php", "  return function ($a) use ($b) {"), ("a.php", "  foreach ($a as $b) {")):
        assert defs(line + "\n}\n", path) == {}, (path, line)
    # F500: a statement's word after a type or modifier is a method's name; a bare `if`-like chain stays unnamed
    for path, line, name in (("A.java", "  public Foo with(int a) {", "with"), ("A.java", "  void function(int a) {", "function"),
                             ("A.java", "  void constructor(int a) {", "constructor"), ("a.cpp", "void function(int a) {", "function"),
                             ("a.cpp", "void with(int a) {", "with"), ("a.ts", "  public with(a: number): this {", "with"), ("a.ts", "  with(a) {", "with")):
        assert list(defs(line + "\n}\n", path)) == [name], (path, line)
    for path, line in (("a.js", "  else while (x) {"), ("a.js", "  do if (x) {"), ("a.cpp", "  else while (x) {"), ("A.java", "  do if (x) {")):
        assert defs(line + "\n}\n", path) == {}, (path, line)
    # F306: a Ruby endless method's body is no signature; a default value in parentheses still is
    asked, out = names({"e.rb": "def foo = 1\ndef bar(a = 1) = 2\n"}, {"e.rb": "def foo = 2\ndef bar(a = 3) = 2\n"})
    assert asked == ["bar"], (asked, out)
    # F302: a file name that is not UTF-8 ends with no traceback, through the real script; the line names it, escaped
    if os.name == "posix":
        with tempfile.TemporaryDirectory() as W:
            g = lambda *a, **k: subprocess.run(["git", "-C", W] + list(a), check=True, capture_output=True, **k)
            g("init", "-q"), g("config", "user.name", "t"), g("config", "user.email", "t@example.com")
            blob = g("hash-object", "-w", "--stdin", input=b"func goneB(a: Int) {\n}\n").stdout.decode().strip()
            for raw in (b"caf\xe9.swift", b"caf\xe9.sh"):
                g("update-index", "--add", "--cacheinfo", b"100644," + blob.encode() + b"," + raw)
            g("commit", "-qm", "one")
            g("update-index", "--force-remove", b"caf\xe9.swift")
            g("update-index", "--force-remove", b"caf\xe9.sh")
            g("commit", "-qm", "two")
            p = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "-p", W, "HEAD~1..HEAD"], capture_output=True)
            said = p.stdout.decode("utf-8") + p.stderr.decode("utf-8", "replace")
            assert p.returncode == 0 and "Traceback (most recent call last):\n  File" not in p.stderr.decode("utf-8", "replace"), said
            assert "== removed: goneB" in said and "not compared: caf\\udce9.sh;" in said, said
    # the word search for a removed name covers the file type, and a namesake's def is no caller
    with tempfile.TemporaryDirectory() as W:
        g = lambda *a: subprocess.run(["git", "-C", W] + list(a), check=True, capture_output=True)
        g("init", "-q")
        for f, text in (("a.swift", "func other() {\n  oldHelper(1)\n}\n"), ("b.swift", "func oldHelper(a: Int) {\n}\n"),
                        ("c.go", "oldHelper()\n"), ("h.h", "int gone_c(int a);\n"), ("i.cpp", "gone_c(1);\n")):
            with open(os.path.join(W, f), "w") as fh:
                fh.write(text)
        g("add", "-A")
        assert word_hits(W, "oldHelper", "gone.swift") == ["[grep only] a.swift:2  oldHelper(1)"], "only Swift files; no def line"
        assert "[grep only] i.cpp:1  gone_c(1);" in word_hits(W, "gone_c", "v.c"), "a C name: the C family's files"
    # F26: the JVM family, both ways; another family's file is not searched; F22: a caller's file name git would quote
    with tempfile.TemporaryDirectory() as W:
        g = lambda *a: subprocess.run(["git", "-C", W] + list(a), check=True, capture_output=True)
        g("init", "-q")
        for f, text in (("build.kts", "goneK(1)\nJ.goneJ(2)\n"), ("use.kt", "J.goneJ(1)\ngoneK(2)\n"), ("U.java", "class U { int a = goneK(1); }\n"),
                        ("o.cpp", "goneK(1);\n"), ("\u00e9 s.swift", "goneS(1)\n")):
            with open(os.path.join(W, f), "w") as fh:
                fh.write(text)
        g("add", "-A")
        assert word_hits(W, "goneK", "k.kt") == ["[grep only] U.java:1  class U { int a = goneK(1); }", "[grep only] build.kts:1  goneK(1)", "[grep only] use.kt:2  goneK(2)"], word_hits(W, "goneK", "k.kt")
        assert word_hits(W, "goneJ", "J.java") == ["[grep only] build.kts:2  J.goneJ(2)", "[grep only] use.kt:1  J.goneJ(1)"], word_hits(W, "goneJ", "J.java")
        assert word_hits(W, "goneS", "g.swift") == ["[grep only] \u00e9 s.swift:1  goneS(1)"], word_hits(W, "goneS", "g.swift")


def main(argv):
    if argv[1:] == ["--selftest"]:
        return selftest()
    if argv[1:] in (["--help"], ["-h"]):
        return print(__doc__)
    args = argv[1:]
    W = args[args.index("-p") + 1] if "-p" in args else git(os.getcwd(), "rev-parse", "--show-toplevel").strip()
    spec = [a for i, a in enumerate(args) if a != "-p" and (i == 0 or args[i - 1] != "-p")]
    if len(spec) != 1 or not (spec[0] == "--cached" or ".." in spec[0]):
        sys.exit(__doc__)
    sys.stdout.reconfigure(errors="backslashreplace")   # a file name that is not UTF-8
    print(check(W, spec[0]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
