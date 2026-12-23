#!/usr/bin/env python3
"""The citation check of kiss-docs back-fill (references/back-fill.md, steps 3 and 4): every `<path>:<line>` that a
page's marks cite must exist at the commit in the page's `Commit:` line. A relative PAGE is read from REPO, not from the
shell's folder.

  python3 -I cite.py REPO PAGE...
  python3 -I cite.py --move OLD NEW REPO PAGE...   write the new line numbers into each page, from commit OLD to commit NEW
  python3 -I cite.py --selftest

A mark is `(confirmed: ...)`, `(inferred: ...)` or `(not confirmed: ...)`, or the same with no parentheses up to the
next `|` or the line's end (a table cell); in it each `<path>:<line>` and
`<path>:<from>-<to>` is a citation, and a bare `<line>` or `<from>-<to>` after a comma continues the last path.
Text outside a mark is never read; a `test` or `screenshot` mark is not checked.
A citation fails when its file is not at the commit, or a line is below 1 or past the file's last line. A page with a
citation and no `Commit:` line fails. Prints one line per failure, then `citations <n>, bad <n>`.
Exit 0: all good; 1: a failure; 2: a page that does not exist or a repo that is not a git repo.

--move changes a citation whose lines all have the same text at NEW, one after the other (the same text can have a new
meaning: read the diff of the cited files too). It leaves every other citation
as it is and prints it with the reason: read those yourself. Then `moved <n>, left <n>`. It never changes the `Commit:` line.
Run it once for each step from OLD to NEW: a second run moves the numbers again.
Exit 0: every citation has its line; 1: some were left; 2 as above, or a commit the repo does not have (nothing is written).
"""
import collections, difflib, functools, os, re, subprocess, sys, tempfile

COMMIT = re.compile(r"^Commit:\s*([0-9a-f]{7,40})\b", re.M)
MARK = re.compile(r"\((not confirmed|confirmed|inferred):([^)]*)\)")
BARE = re.compile(r"\b(not confirmed|confirmed|inferred):([^|\n]*)")   # a mark with no parentheses: a table cell, a line end
CITE = re.compile(r"(?<![\w./-])(\.?[A-Za-z0-9_][\w./-]*):(\d+)(?:-(\d+))?(?![\w])")   # one leading dot: .github/, .env
CONT = re.compile(r"^(\d+)(?:-(\d+))?$")


def citations(text):
    """[(path, from, to)] from the marks of a page; a test or screenshot mark holds none."""
    out = []
    bare = BARE.findall(MARK.sub(" ", text))                 # a mark in parentheses is read once, by MARK
    for _, body in MARK.findall(text) + bare:
        body = body.replace("`", "").strip()
        if body.startswith(("test ", "screenshot ")):
            continue
        last = None
        for part in body.split(","):
            m = CONT.match(part.strip())
            if m and last:                                     # "src/a.py:5, 15-16": the 15-16 continues src/a.py
                out.append((last, int(m.group(1)), int(m.group(2) or m.group(1))))
                continue
            for path, a, b in CITE.findall(part):
                last = path
                out.append((path, int(a), int(b or a)))
    return out


@functools.lru_cache(None)
def lines_at(repo, sha, path):
    """The lines of path at sha, or None when it is not there. Read once: a page cites one file many times."""
    r = subprocess.run(["git", "-C", repo, "show", "%s:%s" % (sha, path)], capture_output=True)
    return r.stdout.decode("utf-8", "replace").splitlines() if r.returncode == 0 else None


def refused(repo, pages, *commits):
    """Why nothing can be read, or None."""
    if subprocess.run(["git", "-C", repo, "rev-parse", "--git-dir"], capture_output=True).returncode:
        return "%s: not a git repo" % repo
    for sha in commits:
        if subprocess.run(["git", "-C", repo, "rev-parse", "-q", "--verify", "--end-of-options", sha + "^{commit}"], capture_output=True).returncode:
            return "%s: no such commit" % sha
    for page in pages:
        if not os.path.isfile(page):                          # a regular file only: a FIFO would block the read
            return "%s: no such page" % page


def span(a, b):
    return "%d-%d" % (a, b) if b != a else "%d" % a


def rewrite(text, new):
    """The text with `new(path, a, b)`, a pair of lines, in place of the lines of each citation that `citations` reads."""
    held = []

    def body(s):
        if s.replace("`", "").strip().startswith(("test ", "screenshot ")):
            return s
        last, out = None, []

        def one(m):
            nonlocal last
            last = m.group(1)
            return last + ":" + span(*new(last, int(m.group(2)), int(m.group(3) or m.group(2))))
        for part in s.split(","):
            m = CONT.match(part.replace("`", "").strip())
            out.append(re.sub(r"\d+(?:-\d+)?", lambda _: span(*new(last, int(m.group(1)), int(m.group(2) or m.group(1)))), part, count=1)
                       if m and last else CITE.sub(one, part))
        return ",".join(out)

    def hold(m):
        held.append("(%s:%s)" % (m.group(1), body(m.group(2))))
        return "\0%d\0" % (len(held) - 1)
    text = BARE.sub(lambda m: "%s:%s" % (m.group(1), body(m.group(2))), MARK.sub(hold, text))
    return re.sub("\0(\\d+)\0", lambda m: held[int(m.group(1))], text)


def move(old, new, repo, pages):
    why = refused(repo, pages, old, new)
    if why:
        return 2, [why]

    @functools.lru_cache(None)
    def table(path):
        """{line at old: line at new} for the lines with the same text, or the reason there is none."""
        a, b = lines_at(repo, old, path), lines_at(repo, new, path)
        if a is None or b is None:
            return "not in the repo at %s" % (old if a is None else new)
        return {i + k + 1: j + k + 1 for i, j, n in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks()
                for k in range(n)}
    moved, left, out = 0, 0, []
    for page in pages:
        with open(page, encoding="utf-8", errors="surrogateescape", newline="") as f:
            text = f.read()
        seen = collections.Counter()

        def to(path, a, b):
            nonlocal moved, left
            seen[path, a, b] += 1
            t = table(path)
            if isinstance(t, dict) and a <= b and all(t.get(k) == t.get(a, -b) + k - a for k in range(a, b + 1)):
                moved += t[a] != a
                return t[a], t[b]
            left += 1
            out.append("%s: %s:%s: %s" % (page, path, span(a, b), "its lines changed" if isinstance(t, dict) else t))
            return a, b
        after = rewrite(text, to)
        for path, a, b in (collections.Counter(citations(text)) - seen).elements():      # a form that only the check reads
            left += 1
            out.append("%s: %s:%s: written in a form that --move cannot change" % (page, path, span(a, b)))
        if after != text:
            with open(page, "w", encoding="utf-8", errors="surrogateescape", newline="") as f:
                f.write(after)
    return (1 if left else 0), out + ["moved %d, left %d" % (moved, left)]


def report(repo, pages):
    why = refused(repo, pages)
    if why:
        return 2, [why]
    bad, count, out = 0, 0, []
    for page in pages:
        text = open(page, encoding="utf-8", errors="replace").read()
        cites = citations(text)
        count += len(cites)
        m = COMMIT.search(text)
        if cites and not m:
            bad += 1
            out.append("%s: no Commit: line, so its %d citations cannot be checked" % (page, len(cites)))
            continue
        for path, a, b in cites:
            n = lines_at(repo, m.group(1), path)
            n = n if n is None else len(n)
            why = ("not in the repo at %s" % m.group(1) if n is None else "below line 1" if a < 1
                   else "a range that ends before it starts" if b < a else "past the last line (%d)" % n if b > n else "")
            if why:
                bad += 1
                out.append("%s: %s:%s: %s" % (page, path, span(a, b), why))
    return (1 if bad else 0), out + ["citations %d, bad %d" % (count, bad)]


def selftest():
    with tempfile.TemporaryDirectory() as d:
        repo = os.path.join(d, "repo")
        os.makedirs(os.path.join(repo, "src"))
        open(os.path.join(repo, "src", "app.py"), "w").write("".join("line %d\n" % i for i in range(1, 21)))
        os.makedirs(os.path.join(repo, ".github"))
        open(os.path.join(repo, ".github", "ci.yml"), "w").write("on: push\njobs: {}\n")
        git = ["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid"]
        subprocess.run(["git", "init", "-q", repo], check=True)
        subprocess.run(git + ["add", "-A"], check=True)
        subprocess.run(git + ["commit", "-q", "-m", "a"], check=True)
        sha = subprocess.run(["git", "-C", repo, "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()

        def run(body, commit=True):
            page = os.path.join(d, "page.md")
            open(page, "w").write("# P\n\n" + ("Commit: %s.\n" % sha if commit else "") + body)
            return report(repo, [page])

        good = run("- A (confirmed: src/app.py:3). B (confirmed: `src/app.py:4-20`). C (inferred: src/app.py:5, 15-16).\n"
                   "- D (confirmed: test tests/test_loans.py:999). E (confirmed: screenshot docs/reference/img/x.png).\n"
                   "- Outside a mark: x.py:9 and src/gone.py:99 are not read. (not confirmed: changed in abc1234)\n")
        assert good == (0, ["citations 4, bad 0"]), good                       # single, range, the comma form
        assert run("- A (confirmed: .github/ci.yml:2).\n") == (0, ["citations 1, bad 0"])   # a path that starts with a dot
        code, out = run("- A (confirmed: .github/ci.yml:3). B (inferred: ..x/a.py:1).\n")
        assert code == 1 and out[0].endswith(".github/ci.yml:3: past the last line (2)") and out[-1] == "citations 1, bad 1", out
        assert run("| loans | confirmed: src/app.py:7 |\n| x | not confirmed: none found |\n") == (0, ["citations 1, bad 0"])
        code, out = run("| loans | confirmed: src/app.py:30 | note |\n")                   # a bare mark in a table cell
        assert code == 1 and out[0].endswith("src/app.py:30: past the last line (20)") and out[-1] == "citations 1, bad 1", out
        assert run("- A (confirmed: src/app.py:2), then inferred: src/app.py:3\n") == (0, ["citations 2, bad 0"])  # once each
        code, out = run("- A (confirmed: src/app.py:21).\n")
        assert code == 1 and out[0].endswith("src/app.py:21: past the last line (20)") and out[-1] == "citations 1, bad 1", out
        code, out = run("- A (inferred: src/app.py:2, 0-3).\n")
        assert code == 1 and "src/app.py:0-3: below line 1" in out[0] and out[-1] == "citations 2, bad 1", out
        code, out = run("- A (confirmed: src/app.py:9-4).\n")
        assert code == 1 and "src/app.py:9-4: a range that ends before it starts" in out[0], out
        code, out = run("- A (confirmed: src/gone.py:1).\n")
        assert code == 1 and "src/gone.py:1: not in the repo at %s" % sha in out[0], out
        code, out = run("- A (confirmed: src/app.py:1).\n", commit=False)
        assert code == 1 and "no Commit: line" in out[0], out
        assert run("No marks here, only x.py:9.\n", commit=False) == (0, ["citations 0, bad 0"])
        assert report(repo, [os.path.join(d, "none.md")])[0] == 2              # a page that does not exist
        assert report(d, [os.path.join(d, "page.md")])[0] == 2                 # not a git repo
        assert report(repo, [d])[0] == 2                                       # a folder is not a page

        lines = open(os.path.join(repo, "src", "app.py")).read().splitlines(True)               # --move
        lines[9:10] = ["other\n"]                                                                # line 10 changed
        open(os.path.join(repo, "src", "app.py"), "w").write("new\n" + "".join(lines))           # and one line above all
        subprocess.run(git + ["rm", "-q", ".github/ci.yml"], check=True)
        subprocess.run(git + ["commit", "-q", "-am", "b"], check=True)
        page = os.path.join(d, "page.md")
        body = ("# P\r\n\nCommit: %s.\n- A (confirmed: src/app.py:3). B (confirmed: `src/app.py:4-6`, 15-16, 20). Text src/app.py:3.\n"
                "| x | inferred: src/app.py:7, see (confirmed: src/app.py:8,\n12) | y:9 |\n(confirmed: test src/app.py:3)\n"
                "- C (confirmed: src/app.py:9-11, .github/ci.yml:1). D (confirmed: `src/app.py`:2)\n") % sha
        open(page, "wb").write(body.encode() + b"\xff")                                         # a byte that is no UTF-8 stays
        code, out = move(sha, "HEAD", repo, [page])
        want = (body.replace("(confirmed: src/app.py:3)", "(confirmed: src/app.py:4)").replace("4-6`, 15-16, 20)", "5-7`, 16-17, 21)")
                .replace("inferred: src/app.py:7", "inferred: src/app.py:8").replace("(confirmed: src/app.py:8,\n12)", "(confirmed: src/app.py:9,\n13)"))
        assert open(page, "rb").read() == want.encode() + b"\xff", open(page, "rb").read()
        assert (code, [l[len(page) + 2:] for l in out[:-1]], out[-1]) == (1, [
            "src/app.py:9-11: its lines changed", ".github/ci.yml:1: not in the repo at HEAD",
            "src/app.py:2: written in a form that --move cannot change"], "moved 7, left 3"), (code, out)
        assert move("0" * 40, "HEAD", repo, [page]) == (2, ["%s: no such commit" % ("0" * 40)])
        assert move(sha, "HEAD", repo, [os.path.join(d, "none.md")])[0] == 2
        assert open(page, "rb").read() == want.encode() + b"\xff", "a refusal writes nothing"

        other = os.path.join(d, "other")                                                        # a shell in another checkout
        os.makedirs(other)
        for folder in (repo, other):
            open(os.path.join(folder, "p.md"), "w").write("Commit: %s\n- A (confirmed: src/app.py:3).\n" % sha)
        cli = lambda *a: subprocess.run([sys.executable, "-I", os.path.abspath(__file__), *a, repo, "p.md"], cwd=other, capture_output=True, text=True)
        r = cli("--move", sha, "HEAD")
        got = [open(os.path.join(folder, "p.md")).read().split("app.py:")[1] for folder in (repo, other)]
        assert (r.returncode, got) == (0, ["4).\n", "3).\n"]), ("a relative PAGE is REPO's", r, got)
        os.remove(os.path.join(other, "p.md"))
        r = cli()
        assert (r.returncode, r.stdout) == (0, "citations 1, bad 0\n"), r
    print("cite selftest ok")


def main(argv):
    if argv[1:] == ["--selftest"]:
        return selftest()
    if len(argv) < 3 or argv[1] == "--move" and len(argv) < 6:
        sys.exit(__doc__)
    at = 4 if argv[1] == "--move" else 1
    repo, pages = argv[at], [os.path.join(argv[at], p) for p in argv[at + 1:]]      # the shell can stand in another checkout
    code, out = move(argv[2], argv[3], repo, pages) if at == 4 else report(repo, pages)
    print("\n".join(out))
    sys.exit(code)


if __name__ == "__main__":
    main(sys.argv)
