#!/usr/bin/env python3
"""The leak scan before a push: does a commit hold a private word? This repo is public. Standard library only.

    python3 -I tools/leak_scan.py [repo [range]]   read each commit of the range (default origin/main..HEAD: what origin
                                                   does not have): its message, and the name and the text of each file it
                                                   adds or changes; then the name and the text of every file at HEAD.
                                                   Exit 0: nothing found; 1: found, one line each with the commit and the
                                                   place; 2: refused, with the reason (no answer about the words)
    python3 -I tools/leak_scan.py --selftest       plant words in scratch repos and see them found

The words are in .kiss/leak-words.txt of the main checkout, which git ignores: one regular expression per line, upper and
lower case alike; a line that starts with # is a comment. This file holds none of them.
Not read: files that are not committed, and the author of a commit.
"""
import os, re, subprocess, sys, tempfile

WORDS = os.path.join(".kiss", "leak-words.txt")
RANGE = "origin/main..HEAD"


class Refused(Exception):
    pass


def git(repo, *args, data=None):
    p = subprocess.run(["git", "-C", repo, *args], input=data, capture_output=True)
    if p.returncode:
        raise Refused(f"git {args[0]} failed: {p.stderr.decode('utf-8', 'replace').strip()}")
    return p.stdout


def patterns(top):
    """The compiled lines of the main checkout's words file (the first folder that git worktree list names)."""
    main = git(top, "worktree", "list", "--porcelain").decode("utf-8", "surrogateescape").split("\n", 1)[0][len("worktree "):]
    path, out = os.path.join(main, WORDS), []
    try:
        with open(path, encoding="utf-8-sig") as f:
            rows = f.read().splitlines()
    except (OSError, UnicodeDecodeError) as e:
        raise Refused(f"no word list: {path} cannot be read ({e})")
    for n, row in enumerate(rows, 1):
        if not row.strip() or row.lstrip().startswith("#"):
            continue
        try:
            word = re.compile(row.strip(), re.I | re.M)
        except re.error as e:
            raise Refused(f"{path}:{n} is no regular expression: {e}")
        if word.search(""):
            raise Refused(f"{path}:{n} matches an empty text, so it matches everywhere")
        out.append(word)
    if not out:
        raise Refused(f"no word list: {path} holds no pattern")
    return out


def entries(raw):
    """[(blob, path)] of git's raw -z output (diff-tree: ":mode mode old new status", ls-tree: "mode type blob<TAB>path"); a submodule's blob is None."""
    parts, out = raw.split(b"\0"), []
    while parts and parts[0]:
        row = parts.pop(0)
        if row.startswith(b":"):
            mode, blob, path = row.split()[1], row.split()[3], parts.pop(0)
        else:
            head, path = row.split(b"\t", 1)
            mode, _, blob = head.split()
        out.append((None if mode == b"160000" else blob.decode(), path.decode("utf-8", "replace")))
    return out


def objects(top, names):
    """{name: its bytes} for blobs and commits, in one git call."""
    raw, out, at = git(top, "cat-file", "--batch", data="".join(n + "\n" for n in names).encode()), {}, 0
    for name in names:
        end = raw.index(b"\n", at)
        size = raw[at:end].split()[-1]                                        # "<name> <type> <size>", or "<name> missing"
        if not size.isdigit():
            raise Refused(f"git cat-file does not have {name}")
        at = end + 1 + int(size) + 1
        out[name] = raw[end + 1:at - 1]
    return out


def scan(repo, span):
    """(top folder, number of commits read, the lines found)."""
    top = git(repo, "rev-parse", "--show-toplevel").decode("utf-8", "surrogateescape").rstrip("\n")
    words = patterns(top)
    commits = git(top, "rev-list", "--reverse", "--end-of-options", span, "--").decode().split()
    files = {c: entries(git(top, "diff-tree", "-r", "-m", "-z", "--root", "--no-commit-id", "--diff-filter=d", c)) for c in commits}
    files["HEAD"] = entries(git(top, "ls-tree", "-r", "-z", "HEAD"))
    held = objects(top, list(dict.fromkeys([*commits, *(blob for rows in files.values() for blob, _ in rows if blob)])))

    def hits(text):
        return [(text.count("\n", 0, m.start()) + 1, m.group(0)) for w in words for m in w.finditer(text)]
    seen, found = {}, []
    for at, rows in files.items():
        short = at[:12]
        if at != "HEAD":
            message = held[at].partition(b"\n\n")[2].decode("utf-8", "replace")
            found += [f"{short} message, line {n}: {word}" for n, word in hits(message)]
        for blob, path in dict.fromkeys(rows):
            found += [f"{short} file name {path}: {word}" for _, word in hits(path)]
            if blob is None:
                continue
            if blob not in seen:
                seen[blob] = hits(held[blob].decode("utf-8", "replace"))
            found += [f"{short} {path}:{n}: {word}" for n, word in seen[blob]]
    return top, len(commits), found


def main(argv):
    if argv[1:] == ["--selftest"]:
        return selftest()
    if len(argv) > 3 or any(a.startswith("-") for a in argv[1:]):
        print(__doc__, file=sys.stderr)
        return 2
    span = argv[2] if len(argv) > 2 else RANGE
    try:
        top, n, found = scan(argv[1] if len(argv) > 1 else ".", span)
    except (Refused, OSError) as e:
        print(f"leak scan refused: {e}", file=sys.stderr)
        return 2
    print("\n".join([*found, f"leak scan of {top}: {n} commits read ({span}) and the files of HEAD: "
                     + (f"{len(found)} found" if found else "nothing found")]))
    return 1 if found else 0


def selftest():
    import contextlib, io
    os.environ["GIT_CONFIG_GLOBAL"] = os.devnull
    with tempfile.TemporaryDirectory() as t:
        t = os.path.realpath(t)
        repo, listed = os.path.join(t, "a repo"), os.path.join(t, "a repo", WORDS)

        def g(*a, at=repo):
            return subprocess.run(["git", "-C", at, *a], capture_output=True, text=True, check=True).stdout.strip()

        def put(path, text, at=repo):
            os.makedirs(os.path.dirname(os.path.join(at, path)), exist_ok=True)
            with open(os.path.join(at, path), "wb") as f:
                f.write(text if isinstance(text, bytes) else text.encode())

        def commit(message, at=repo):
            g("add", "-A", at=at), g("commit", "-q", "--allow-empty", "-m", message, at=at)
            return g("rev-parse", "HEAD", at=at)[:12]

        def cli(*a):
            out = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                code = main(["leak_scan.py", *a])
            return code, out.getvalue().splitlines()

        def says(n, what, span=RANGE, top=repo):
            return f"leak scan of {top}: {n} commits read ({span}) and the files of HEAD: {what}"
        os.makedirs(repo)
        g("init", "-q", "-b", "main"), g("config", "user.name", "Zebrafish"), g("config", "user.email", "z@example.com")
        put(".gitignore", ".kiss/\n"), put("a.txt", "one\n")
        put(WORDS, "# private words: tapir\n\n  \\bzebrafish\\b\nquokka[0-9]+\n")
        commit("first"), g("update-ref", "refs/remotes/origin/main", "HEAD")

        # clean: with new commits, and with none
        assert cli(repo) == (0, [says(0, "nothing found")]), cli(repo)
        put("b.txt", "a tapir, zebrafishes, quokka\n"), commit("second"), commit("third")
        assert cli(repo) == (0, [says(2, "nothing found")]), cli(repo)
        clean = g("rev-parse", "HEAD")

        # each place a word can be, with its commit
        put("docs/c.txt", "x\nthe ZebraFish and Quokka12\n")
        first = commit("fourth")
        assert cli(repo) == (1, [f"{first} docs/c.txt:2: ZebraFish", f"{first} docs/c.txt:2: Quokka12", "HEAD docs/c.txt:2: ZebraFish",
                                 "HEAD docs/c.txt:2: Quokka12", says(3, "4 found")]), cli(repo)
        assert cli(os.path.join(repo, "docs"))[1] == cli(repo)[1], "from a folder below the top: the same"
        g("update-ref", "refs/remotes/origin/main", "HEAD")
        assert cli(repo) == (1, ["HEAD docs/c.txt:2: ZebraFish", "HEAD docs/c.txt:2: Quokka12", says(0, "2 found")]), "no new commit: HEAD is still read"
        os.remove(os.path.join(repo, "docs/c.txt")), commit("fifth"), g("update-ref", "refs/remotes/origin/main", clean)
        assert cli(repo) == (1, [f"{first} docs/c.txt:2: ZebraFish", f"{first} docs/c.txt:2: Quokka12", says(2, "2 found")]), "only an older commit holds it"
        assert cli(repo, "HEAD~1..HEAD") == (0, [says(1, "nothing found", "HEAD~1..HEAD")]), cli(repo, "HEAD~1..HEAD")
        g("reset", "-q", "--hard", clean)
        said = commit("a subject\n\nseen on quokka7")
        assert cli(repo) == (1, [f"{said} message, line 3: quokka7", says(1, "1 found")]), cli(repo)
        g("reset", "-q", "--hard", clean)
        put("LICENSE", "Copyright Zebrafish\n")
        licensed = commit("license")
        assert cli(repo) == (1, [f"{at} LICENSE:1: Zebrafish" for at in (licensed, "HEAD")] + [says(1, "2 found")]), cli(repo)
        g("reset", "-q", "--hard", clean)
        g("update-index", "--add", "--cacheinfo", f"160000,{clean},vendor/zebrafish"), g("commit", "-q", "-m", "a submodule")
        linked = g("rev-parse", "HEAD")[:12]                                  # its commit is another repo's: only its name is here
        assert cli(repo) == (1, [f"{at} file name vendor/zebrafish: zebrafish" for at in (linked, "HEAD")] + [says(1, "2 found")]), cli(repo)
        g("reset", "-q", "--hard", clean)
        put("zebrafish/é.txt", "x\n"), put("d.bin", b"\0\xff quokka1\0")
        named = commit("sixth")
        assert cli(repo) == (1, [f"{at} {what}" for at in (named, "HEAD") for what in ("d.bin:1: quokka1", "file name zebrafish/é.txt: zebrafish")]
                             + [says(1, "4 found")]), cli(repo)
        g("reset", "-q", "--hard", clean)
        g("switch", "-q", "-c", "side", "HEAD~1"), commit("side"), g("switch", "-q", "main")     # a merge that adds a word of its own
        g("merge", "-q", "--no-ff", "--no-commit", "side"), put("a.txt", "zebrafish\n")
        merged = commit("merge")
        assert f"{merged} a.txt:1: zebrafish" in cli(repo)[1], cli(repo)
        g("reset", "-q", "--hard", clean)

        # a linked worktree reads the main checkout's list, and its own commits
        tree = os.path.join(t, "linked")
        g("worktree", "add", "-q", "-b", "other", tree)
        put("e.txt", "zebrafish\n", at=tree)
        own = commit("seventh", at=tree)
        assert cli(tree) == (1, [f"{own} e.txt:1: zebrafish", "HEAD e.txt:1: zebrafish", says(1, "2 found", top=tree)]), cli(tree)
        assert not os.path.exists(os.path.join(tree, WORDS))

        # what cannot be answered is refused, and never "nothing found"
        def refused(why, *args):
            code, out = cli(*args)
            assert code == 2 and out[0].startswith("leak scan refused: ") and why in out[0] and "found" not in "".join(out), (why, code, out)
        outside = os.path.join(t, "outside")
        os.mkdir(outside)
        refused("not a git repository", outside), refused("cannot change to", os.path.join(t, "gone"))
        for span in ("no-such..HEAD", "HEAD..no-such", "0" * 40 + "..HEAD"):
            refused("git rev-list failed", repo, span)
        for text, why in (("# only a comment\n\n", "holds no pattern"), ("", "holds no pattern"), ("fine\n(open\n", ":2 is no regular expression"),
                          ("zebrafish|\n", ":1 matches an empty text"), (b"\xff\xfe\n", "cannot be read"), (None, "cannot be read")):
            if text is None:
                os.remove(listed)
            else:
                put(WORDS, text)
            refused(why, repo), refused(why, tree)
        os.mkdir(listed)
        refused("cannot be read", repo)
        g("update-ref", "-d", "refs/remotes/origin/main"), os.rmdir(listed), put(WORDS, "zebrafish\n")
        refused("git rev-list failed", repo)                                  # a repo with no origin/main
        assert cli("--all")[0] == 2, "an unknown option"
    print("leak_scan selftest ok")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
