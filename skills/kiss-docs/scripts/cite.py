#!/usr/bin/env python3
"""The citation check of kiss-docs back-fill (references/back-fill.md, steps 3 and 4): every `<path>:<line>` that a
page's marks cite must exist at the commit in the page's `Commit:` line.

  python3 -I cite.py REPO PAGE...
  python3 -I cite.py --selftest

A mark is `(confirmed: ...)`, `(inferred: ...)` or `(not confirmed: ...)`, or the same with no parentheses up to the
next `|` or the line's end (a table cell); in it each `<path>:<line>` and
`<path>:<from>-<to>` is a citation, and a bare `<line>` or `<from>-<to>` after a comma continues the last path.
Text outside a mark is never read; a `test` or `screenshot` mark is not checked.
A citation fails when its file is not at the commit, or a line is below 1 or past the file's last line. A page with a
citation and no `Commit:` line fails. Prints one line per failure, then `citations <n>, bad <n>`.
Exit 0: all good; 1: a failure; 2: a page that does not exist or a repo that is not a git repo.
"""
import os, re, subprocess, sys, tempfile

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


def lines_at(repo, sha, path):
    """The line count of path at sha, or None when it is not there."""
    r = subprocess.run(["git", "-C", repo, "show", "%s:%s" % (sha, path)], capture_output=True)
    return len(r.stdout.decode("utf-8", "replace").splitlines()) if r.returncode == 0 else None


def report(repo, pages):
    if subprocess.run(["git", "-C", repo, "rev-parse", "--git-dir"], capture_output=True).returncode:
        return 2, ["%s: not a git repo" % repo]
    for page in pages:
        if not os.path.isfile(page):                          # a regular file only: a FIFO would block the read
            return 2, ["%s: no such page" % page]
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
            span = "%s:%d" % (path, a) + ("-%d" % b if b != a else "")
            n = lines_at(repo, m.group(1), path)
            why = ("not in the repo at %s" % m.group(1) if n is None else "below line 1" if a < 1
                   else "a range that ends before it starts" if b < a else "past the last line (%d)" % n if b > n else "")
            if why:
                bad += 1
                out.append("%s: %s: %s" % (page, span, why))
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
    print("cite selftest ok")


def main(argv):
    if argv[1:] == ["--selftest"]:
        return selftest()
    if len(argv) < 3:
        sys.exit(__doc__)
    code, out = report(argv[1], argv[2:])
    print("\n".join(out))
    sys.exit(code)


if __name__ == "__main__":
    main(sys.argv)
