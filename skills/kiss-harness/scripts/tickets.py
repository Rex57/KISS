#!/usr/bin/env python3
"""The run's feature list, RUN/tickets.json (SKILL.md, step 2).

  python3 -I tickets.py check RUN        the shape; after `freeze`, also: only `passes` changed; a WARN (exit 0)
                                         for an acceptance line that orders the full check without the
                                         `(reviewer) ` prefix, and (before `freeze` only) for each symbol that repo's CodeGraph
                                         index does not hold
  python3 -I tickets.py freeze RUN       copy tickets.json to tickets.orig.json at the build start
  python3 -I tickets.py open RUN         the open tickets, one per line
  python3 -I tickets.py plan RUN [--one] one or two implementers ("lanes"), from depends_on and files: two only when the
                                         second saves at least 20% of the build weight (--one: the owner wants one).
                                         Writes RUN/lanes.json and prints the plan, a WARN for each line that the facts
                                         file lacks, and the offer of a remote proof: all of it is for the tickets gate
  python3 -I tickets.py merge RUN N      take the other implementer's finished commits into implementer N's worktree
                                         (run.json's W, BR, W2, BR2), only while N is stopped. Exit 3 on a conflict, with the
                                         text for implementer N; a conflict, a refusal and a stop in the middle leave the
                                         worktree as it was (git 2.38 or later)
  python3 -I tickets.py pass RUN ID [W]  set one ticket to passed, one writer at a time; W (needed with two lanes) is the
                                         worktree whose HEAD holds the ticket's commit
  python3 -I tickets.py continue RUN [ELAPSED=<s>] [BUDGET=<s>] [--review ID]... [--lane N]   the controller's message (at most 3 open
                                         tickets, in file order, up to the first risky one; 2 in a run of more than 8 tickets), or nothing when all pass; without ELAPSED= and
                                         BUDGET=, the clock of prompt.py from RUN/run.json (none without a start; its
                                         budget: run.json's BUDGET, else the computed one); with --review (a risky ticket under review alone), only the open
                                         tickets that do not depend on it, or nothing
                                         when all of them do; with --lane, only that lane's tickets
                                         whose needs are built and, from the other lane, merged into its worktree (run.json's
                                         W, W2)
  python3 -I tickets.py --selftest

One ticket: {"id", "title", "spec", "acceptance": [...], "passes": false} and, optional, "files", "symbols",
"depends_on" (ids), "risky" (the reviewer also checks it alone), "weight"
(1 to 3, default 1: 10 minutes each in the computed budget; 2 for a 3D view, a drag gesture or a drawer).
JSON, not Markdown: an agent edits only `passes`, and `check` refuses any other change.
"""
import glob, json, os, re, subprocess, sys, time

try:
    import fcntl
except ImportError:          # Windows
    fcntl = None

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cgcallers  # noqa: E402  (the one reader of the CodeGraph index)
import heavy  # noqa: E402  (the facts file's heavy tests and the free memory)
import prompt  # noqa: E402  (the run's clock and budget are prompt.py's own)

ID = re.compile(r"^[A-Z][A-Z0-9]*-[0-9]+$")
SAVES = 20   # percent of the build weight a second implementer must save (D5)
BATCH = 3   # D2: the most open tickets one implementer turn builds, so the context check runs between batches
LONG, LONG_BATCH = 8, 2   # D15: a run of more than 8 tickets builds at most 2 per turn
OPTIONAL = {"files": list, "symbols": list, "depends_on": list, "risky": bool}
JS = (".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx")
# shortcut: a fixed list of code file types (check runs without W's index); add a type when a project needs it
CODE = {".py", *JS, ".svelte", ".vue", ".go", ".rs", ".java", ".kt", ".kts", ".swift",
        ".rb", ".php", ".c", ".h", ".cc", ".cpp", ".hpp", ".m", ".mm", ".cs", ".sh"}


def load(run, name="tickets.json"):
    with open(os.path.join(run, name)) as f:
        return json.load(f)


def problems(rows, orig=None):
    out = []
    if not isinstance(rows, list) or not rows:
        return ["tickets.json is a non-empty list"]
    ids = [r.get("id") for r in rows if isinstance(r, dict)]
    for i, r in enumerate(rows):
        if not isinstance(r, dict):
            out.append(f"[{i}] is not an object")
            continue
        tid = r.get("id")
        if not isinstance(tid, str) or not ID.match(tid):
            out.append(f"[{i}] id {tid!r}: like T-1")
        for k in ("title", "spec"):
            if not isinstance(r.get(k), str) or not r[k].strip():
                out.append(f"{tid}: {k} is a non-blank string")
        acc = r.get("acceptance")
        if not isinstance(acc, list) or not acc or not all(isinstance(a, str) and a.strip() for a in acc):
            out.append(f"{tid}: acceptance is a non-empty list of non-blank strings (the definition of done)")
        if type(r.get("passes")) is not bool:
            out.append(f"{tid}: passes is true or false")
        for k, t in OPTIONAL.items():
            if k in r and not isinstance(r[k], t):
                out.append(f"{tid}: {k} is a {t.__name__}")
        for d in r.get("depends_on") or []:
            if d not in ids or d == tid:
                out.append(f"{tid}: depends_on {d!r} is not another ticket")
        if "weight" in r and (type(r["weight"]) is not int or not 1 <= r["weight"] <= 3):   # D17
            out.append(f"{tid}: weight is a whole number from 1 to 3")
        extra = set(r) - {"id", "title", "spec", "acceptance", "passes", "weight", "seeds"} - set(OPTIONAL)   # seeds: a run begun before version 4
        if extra:
            out.append(f"{tid}: unknown keys {sorted(extra)}")
    if len(set(ids)) != len(ids):
        out.append("ids repeat")
    if orig is not None:
        if [r.get("id") for r in orig] != ids:
            out.append("tickets were added, removed or moved after the freeze")
        for a, b in zip(orig, rows):
            if isinstance(a, dict) and isinstance(b, dict):
                changed = sorted(k for k in set(a) | set(b) if k != "passes" and a.get(k) != b.get(k))
                if changed:
                    out.append(f"{b.get('id')}: {changed} changed after the freeze; only passes may")
    return out


def warnings(rows):
    """An acceptance line without `(reviewer) ` that orders the full check (run it, or through it) asks the implementer
    for what only the controller runs: warn, never fail."""
    return [
        f"WARN {r['id']}: acceptance line {n} asks the implementer for the full check, which the controller runs once at "
        "the end: mark it `(reviewer) ` or name the tests it means"
        for r in rows for n, a in enumerate(r.get("acceptance") or [], 1)
        if isinstance(a, str) and prompt.FULL_CHECK_ORDER.search(a) and not a.startswith("(reviewer) ")]


def unindexed(rows, root, run=cgcallers.call):
    """A WARN for each ticket symbol root's index does not hold, never a failure: a ticket may name one it creates."""
    if not os.path.isdir(os.path.join(root, ".codegraph")):
        return [f"symbol check skipped: no CodeGraph index in {root}"]
    try:
        return [f"WARN {r['id']}: symbol {s} is not in the index (fine when the ticket creates it)"
                for r in rows for s in r.get("symbols") or [] if not cgcallers.exists(root, s, run)]
    except (OSError, subprocess.TimeoutExpired):
        return ["symbol check skipped: codegraph did not run"]


def open_tickets(rows):
    return [r for r in rows if not r["passes"]]


def waits_for(rows, tid):
    """The ids of the tickets that depend on tid, directly or through another ticket."""
    deps = {r["id"]: set(r.get("depends_on") or []) for r in rows}
    out, grew = set(), True
    while grew:
        more = {i for i, d in deps.items() if d & (out | {tid})} - out
        out, grew = out | more, bool(more)
    return out


def needs(rows):
    """Each ticket's id -> the ids it is built after: its depends_on, and for each file or folder it names the ticket
    before it that names the same one, a folder that holds it or a file in it. Paths are compared as written."""
    out, last = {r["id"]: set(r.get("depends_on") or []) for r in rows}, {}

    def after(a, b, seen):
        """a is built after b, directly or through others. seen: one set for one search, so each ticket is visited once."""
        return any(n == b or n not in seen and not seen.add(n) and after(n, b, seen) for n in out.get(a, ()))

    for r in rows:
        files = {os.path.normpath(f) for f in r.get("files") or []}
        for f in sorted(files):
            for e, tid in last.items():
                # a file link against a need the other way round would make both wait for ever
                if ((f + os.sep).startswith(e + os.sep) or (e + os.sep).startswith(f + os.sep)) and not after(tid, r["id"], set()):
                    out[r["id"]].add(tid)
        last.update(dict.fromkeys(files, r["id"]))
    return out


def plan(rows, one=False):
    """{"lanes": [[ids], ...], "one": build weight of one implementer, "span": of the plan}. A chain stays with its
    implementer; a ticket with no need, a second branch of a fork and a join go where they end first."""
    # shortcut: it places each ticket in file order, so it can miss a plan that saves 20% (6 of 400 random lists);
    # search all orders when that costs an owner a real run
    after, lane_of, ends, free, follows = needs(rows), {}, {}, [0, 0], set()
    total = sum(r.get("weight", 1) for r in rows)
    lanes, todo = [[], []], list(rows)
    while todo:
        # the next one in file order whose needs are placed; a cycle or a missing need: take the first as it is
        r = next((r for r in todo if after[r["id"]] <= set(lane_of)), todo[0])
        todo.remove(r)
        tid = r["id"]
        need = [n for n in after[tid] if n in lane_of]
        ready = max((ends[n] for n in need), default=0)
        end = [max(free[n], ready) + r.get("weight", 1) for n in (0, 1)]
        home = lane_of[max(need, key=ends.get)] if need else 0
        chain = need and {lane_of[n] for n in need} == {home} and not any((n, home) in follows for n in need)
        lane = home if chain or end[home] <= end[1 - home] else 1 - home
        lane_of[tid], ends[tid], free[lane] = lane, end[lane], end[lane]
        follows.update((n, lane) for n in need)
        lanes[lane].append(tid)
    span = max(free)
    if one or 100 * (total - span) < SAVES * total:
        return {"lanes": [[r["id"] for r in rows]], "one": total, "span": total, "could": span}
    return {"lanes": lanes, "one": total, "span": span, "could": span}


def plan_text(rows, p, one=False):
    minutes = prompt.PER_TICKET_S // 60
    saved = 100 * (p["one"] - p["could"]) // p["one"]
    if len(p["lanes"]) == 1:
        head = ("plan: 1 implementer, as you asked" if one else
                f"plan: 1 implementer (a second one saves {saved}% of the build, under {SAVES}%)")
    else:
        head = (f"plan: 2 implementers, about {(p['one'] - p['span']) * minutes} of {p['one'] * minutes} minutes of "
                f"building saved ({saved}%)")
    out = [head] + [f"implementer {n}: {', '.join(ids)}" for n, ids in enumerate(p["lanes"], 1)]
    if len(p["lanes"]) > 1:
        lane_of = {t: n for n, ids in enumerate(p["lanes"]) for t in ids}
        out += [f"{t} starts after {n} is merged" for t, ns in needs(rows).items() for n in sorted(ns)
                if lane_of[n] != lane_of[t]]
    blind = [r["id"] for r in rows if not r.get("files")]
    if blind:
        out.append(f"no files (nobody can see a collision with these before the merge): {', '.join(blind)}")
    return "\n".join(out)


CI_FILES = (".github/workflows/*.yml", ".github/workflows/*.yaml", ".gitlab-ci.yml", ".circleci/config.yml",
            "azure-pipelines.yml", "bitbucket-pipelines.yml", "Jenkinsfile")
LONG_CHECK = 10   # minutes: a longer full check is worth a run on CI


def facts_of(run):
    """(the repo, its facts file) of a run folder, <repo>/.kiss/runs/<run>."""
    repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(run))))
    return repo, (prompt.read_run(run) or {}).get("PROJECT") or os.path.join(repo, ".kiss", "project.md")


def offer(run):
    """What the tickets gate says about a remote proof, or "": nothing once the facts file answers it."""
    repo, facts = facts_of(run)
    try:
        with open(facts) as f:
            text = f.read()
    except (OSError, ValueError):
        return f"remote proof: no offer, {facts} cannot be read"
    if re.search(r"^\W*Remote proof:", text, re.M):
        return ""
    if not any(glob.glob(os.path.join(glob.escape(repo), p)) for p in CI_FILES):
        return "remote proof: no offer, the repo has no CI workflow"
    m = re.search(r"^\W*Full check time:\s*(\d+)", text, re.M)
    if not m:
        return "remote proof: no offer, the facts file gives no `Full check time:`"
    minutes = int(m.group(1))
    # the two heaviest tests side by side, the heaviest twice when it is the only one; the browser stays here anyway
    needs_gb = sorted((gb for words, gb in heavy.entries(facts) if words != ["browser"]), reverse=True)
    free = heavy.free_gb()
    alone = needs_gb and (heavy.group_of(facts) is not None or free is None
                          or free < needs_gb[0] + needs_gb[:2][-1] + heavy.SPARE_GB)
    if minutes <= LONG_CHECK and not alone:
        return ""
    why = (f"the full check takes {minutes} minutes" if minutes > LONG_CHECK
           else "a heavy test cannot run beside another one on this computer")
    return (f"remote proof, ask the owner once: run the full check of a commit on CI? Here {why}.\n"
            f"- Cost in machine minutes: parts x {minutes} x proofs (one part: {minutes} for each proof).\n"
            "- Who sees the pushed commits: everyone who can read the remote repo; on a public repo that is anyone, and "
            "nobody reviewed the work yet.\n"
            "- What stays on this computer: the test of each ticket itself and the browser check of the reviewer.\n"
            "Answer one of:\n"
            "1. yes, always (recommended): writes `Remote proof:` with the command and `Remote pushes: standing yes for "
            "<host>/<owner/name> <branch pattern>`. Always covers only that repo and that branch pattern: the main branch, "
            "a tag and a release still ask.\n"
            "2. yes, with a question at each run's tickets gate: writes `Remote proof:` with the command and "
            "`Remote pushes: ask`.\n"
            "3. no: `Remote proof: none (owner declined)`.")


def replace(path, data):
    """Write path whole: a temporary file, then a rename, so a stop in the middle keeps the old file."""
    tmp = path + ".tmp"
    try:
        with open(tmp, "w") as f:
            json.dump(data, f, indent=1)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def marks(run):
    """RUN/marks.json, ticket id -> {"sha": the commit that holds it, "s": the run's clock at the mark}; {} with no file."""
    try:
        return load(run, "marks.json")
    except FileNotFoundError:
        return {}


def lanes_of(run):
    """The lanes of RUN/lanes.json, or None with no plan."""
    try:
        return load(run, "lanes.json")["lanes"]
    except FileNotFoundError:
        return None


def mark(run, tid, w=None):
    """Set one ticket to passed. Two implementers write the same list: the lock keeps one mark from losing the other."""
    with open(os.path.join(run, "tickets.lock"), "a") as lock:
        if fcntl:  # shortcut: no lock on Windows; use msvcrt.locking when two lanes are run there
            fcntl.flock(lock, fcntl.LOCK_EX)
        rows = load(run)
        row = next((r for r in rows if r["id"] == tid), None)
        if row is None:
            sys.exit(f"pass {tid!r}: not a ticket id")
        if w:
            p = subprocess.run(["git", "-C", w, "rev-parse", "HEAD"], capture_output=True, text=True)
            if p.returncode:
                sys.exit(f"pass {tid}: cannot read the HEAD of {w} ({p.stderr.strip()}); nothing changed")
            r = prompt.read_run(run) or {}
            at = {"sha": p.stdout.strip(), "s": prompt.elapsed(r) if "START" in r else None}
            replace(os.path.join(run, "marks.json"), dict(marks(run), **{tid: at}))
        elif len(lanes_of(run) or []) > 1:
            sys.exit(f"pass {tid}: with two implementers, name your worktree: pass {run} {tid} <W>")
        row["passes"] = True
        replace(os.path.join(run, "tickets.json"), rows)
    return f"{tid} passes"


def merged(run, tid, w):
    """True when the commit that holds tid is in w's HEAD; False also when that cannot be read, with a line on stderr."""
    sha = marks(run).get(tid, {}).get("sha")
    why = "it has no recorded commit" if not sha else "run.json names no worktree for this lane" if not w else ""
    if not why:
        p = subprocess.run(["git", "-C", w, "merge-base", "--is-ancestor", sha, "HEAD"], capture_output=True, text=True)
        if p.returncode in (0, 1):
            return p.returncode == 0
        why = p.stderr.strip()
    print(f"cannot tell whether {tid} is merged, so what needs it waits: {why}", file=sys.stderr)
    return False


def lane_of_run(run, n):
    """(implementer n's ticket ids, there(id): whether the other one's ticket is merged into n's worktree)."""
    lanes = lanes_of(run)
    if lanes is None or n not in [str(i) for i in range(1, len(lanes) + 1)]:
        sys.exit(f"--lane {n!r}: not a lane of {os.path.join(run, 'lanes.json')} (`tickets.py plan` writes it)")
    w = (prompt.read_run(run) or {}).get("W" if n == "1" else "W2")
    return lanes[int(n) - 1], lambda tid: merged(run, tid, w)


def merge(run, n):
    """Take the other implementer's branch into implementer n's worktree. The merge is made beside the worktree
    (merge-tree, commit-tree) and reaches it by one fast-forward, so nothing is ever half merged. 0, or 3 on a conflict."""
    r = prompt.read_run(run) or {}
    if len(lanes_of(run) or []) != 2 or n not in ("1", "2"):
        sys.exit(f"merge: implementer 1 or 2 of a plan with two, not {n!r}")
    try:
        w, br, other = (r["W"], r["BR"], r["BR2"]) if n == "1" else (r["W2"], r["BR2"], r["BR"])
    except KeyError as e:
        sys.exit(f"merge: run.json has no {e.args[0]}: give it to `prompt.py start`")

    def git(*args, ok=(0,)):
        p = subprocess.run(["git", "-C", w, *args], capture_output=True, text=True)
        if p.returncode not in ok:
            sys.exit(f"merge: `git {' '.join(args)}` failed in {w}, which is unchanged: {p.stderr.strip() or p.stdout.strip()}")
        return p

    head = git("rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
    if head != br:
        sys.exit(f"merge: {w} is on {head}, not on {br}; nothing changed")
    dirty = [l for l in git("status", "--porcelain").stdout.splitlines() if l != "?? .codegraph/"]
    if dirty:
        sys.exit(f"merge: {w} is not clean, so nothing changed: {'; '.join(dirty[:5])}")
    if git("merge-base", "--is-ancestor", other, "HEAD", ok=(0, 1)).returncode == 0:
        print(f"nothing new in {other}")
        return 0
    # always a merge commit, also where a fast-forward would do: then `log --first-parent --no-merges` of a branch is
    # that implementer's own commits, which is what its review reads
    tree = git("merge-tree", "--write-tree", "--name-only", "--no-messages", "HEAD", other, ok=(0, 1))
    if tree.returncode == 1:
        files = ", ".join(tree.stdout.split("\n\n")[0].splitlines()[1:])
        print(f"Merge conflict: the other implementer's branch {other} does not merge into your branch {br}: {files}. Your "
              f"worktree is unchanged. First job of this turn: in {w} run `git merge {other}`, resolve these files so that "
              "the work of both holds, commit the merge with the trailer lines, and run the tests of the files you "
              "resolved. Then go on.")
        return 3
    new = git("commit-tree", tree.stdout.split()[0], "-p", "HEAD", "-p", other, "-m", f"Merge {other} into {br}").stdout.strip()
    git("merge", "-q", "--ff-only", new)
    print(f"merged {other} into {br}")
    return 0


def continue_text(rows, elapsed=None, budget=None, review=(), lane=None, there=lambda tid: False):
    """The controller's next message. review: the risky tickets under review alone. lane: one implementer's ids;
    there(id) says whether a ticket the other one built is merged into this one's worktree."""
    reviews = [review] if isinstance(review, str) else list(review or ())
    left = open_tickets(rows)
    done = {r["id"] for r in rows if r["passes"]}
    # with two lanes a shared file is a need as good as depends_on: the plan and the lane order count it
    after = None if lane is None else needs(rows)
    links = rows if lane is None else [dict(r, depends_on=sorted(after[r["id"]])) for r in rows]
    wait = set().union(*(waits_for(links, r) for r in reviews)) if reviews else set()
    mine = [r for r in left if lane is None or r["id"] in lane]
    go = [r for r in mine if r["id"] not in wait and r["id"] not in reviews]
    if lane is not None:
        ready, have, todo = [], set(), list(go)
        while True:   # in file order, but a ticket comes after one of this message that it needs
            r = next((r for r in todo
                      if all(n in have or n in done and (n in lane or there(n)) for n in after[r["id"]])), None)
            if r is None:
                break
            todo.remove(r)
            ready.append(r)
            have.add(r["id"])
        go = ready
    if not go:
        return ""
    go = go[:LONG_BATCH if len(rows) > LONG else BATCH]
    stop = next((r["id"] for r in go if r.get("risky")), None)
    if stop:                                                   # a risky ticket keeps its own solo review
        go = go[:[r["id"] for r in go].index(stop) + 1]
    risky = f" {stop} is risky: stop after it." if stop else ""
    clock = f" Elapsed {elapsed}s / {budget}s." if elapsed is not None and budget is not None else ""
    text = ("continue: open tickets " + ", ".join(f"{r['id']} ({r['title']})" for r in go)
            + f". {len(rows) - len(left)} of {len(rows)} pass.{clock}")
    waiting = [r["id"] for r in mine if r["id"] in wait]
    own = [t for t in reviews if lane is None or t in lane]
    if not waiting and not own:
        return text + " Build only these, then stop with your final message." + risky
    return (text + " Build only these, then stop with your final message"
            + (f"; do not start {', '.join(waiting)} until the review of {' and '.join(reviews)} is done." if waiting else ".")
            + "".join(f" {t} is under review alone: its fix round comes at your next stop." for t in own)
            + risky)


def selftest():
    old = {"id": "T-1", "title": "a", "spec": "b", "acceptance": ["c"], "passes": False, "seeds": ["q"]}
    assert problems([old]) == [] and problems([dict(old, seed=1)]) == ["T-1: unknown keys ['seed']"]
    import contextlib, io
    good = [{"id": "T-1", "title": "a", "spec": "b", "acceptance": ["c"], "passes": False},
            {"id": "T-2", "title": "d", "spec": "e", "acceptance": ["f"], "passes": False, "depends_on": ["T-1"]}]
    assert problems(good) == []
    assert any("acceptance" in p for p in problems([{**good[0], "acceptance": []}]))
    assert any("passes" in p for p in problems([{**good[0], "passes": "no"}]))
    assert any("depends_on" in p for p in problems([{**good[0], "depends_on": ["T-9"]}]))
    assert any("unknown keys" in p for p in problems([{**good[0], "note": 1}]))
    for w in (1, 2, 3):                                                  # D17: a weight is a whole number from 1 to 3
        assert problems([{**good[0], "weight": w}]) == [], w
    for w in (0, 4, "2", 1.5, True, None):
        assert problems([{**good[0], "weight": w}]) == ["T-1: weight is a whole number from 1 to 3"], (w, problems([{**good[0], "weight": w}]))
    done = [dict(good[0], passes=True), good[1]]
    assert problems(done, good) == [], "only passes changed: fine"
    assert any("only passes may" in p for p in problems([dict(good[0], title="x"), good[1]], good))
    assert any("added, removed" in p for p in problems([good[0]], good))
    assert continue_text(done, 340, 1200).startswith("continue: open tickets T-2 (d). 1 of 2 pass. Elapsed 340s / 1200s.")
    assert continue_text([dict(r, passes=True) for r in good]) == ""
    four = [dict(good[0], passes=True, risky=True), dict(good[1], id="T-2"),
            dict(good[1], id="T-3", title="g", depends_on=["T-2"]), dict(good[0], id="T-4", title="h")]
    assert continue_text(four, review="T-1") == (
        "continue: open tickets T-4 (h). 1 of 4 pass. Build only these, then stop with your final message; do not "
        "start T-2, T-3 until the review of T-1 is done. T-1 is under review alone: its fix round comes at your next "
        "stop."), continue_text(four, review="T-1")
    assert continue_text(four, review="T-2") == (                       # an open ticket under review is not to take
        "continue: open tickets T-4 (h). 1 of 4 pass. Build only these, then stop with your final message; do not "
        "start T-3 until the review of T-2 is done. T-2 is under review alone: its fix round comes at your next "
        "stop."), continue_text(four, review="T-2")
    assert continue_text(four[:3], review="T-1") == "", "every open ticket waits for the risky one: no message"
    assert continue_text(four) == "continue: open tickets T-2 (d), T-3 (g), T-4 (h). 1 of 4 pass. Build only these, then stop with your final message."
    risky = [dict(good[0], passes=True, risky=True), dict(good[1], id="T-2", depends_on=[]),
             dict(good[1], id="T-3", title="g", depends_on=[], risky=True), dict(good[0], id="T-4", title="h")]
    assert continue_text(risky, review="T-1") == (                       # the batch ends at its first risky ticket
        "continue: open tickets T-2 (d), T-3 (g). 1 of 4 pass. Build only these, then stop with your final message. "
        "T-1 is under review alone: its fix round comes at your next stop. T-3 is risky: stop after it."), continue_text(risky, review="T-1")
    assert continue_text(risky) == ("continue: open tickets T-2 (d), T-3 (g). 1 of 4 pass. Build only these, then stop with your final message. "
                                    "T-3 is risky: stop after it."), continue_text(risky)   # also with no review under way
    seven = [dict(good[0], id=f"T-{i}", title=f"t{i}") for i in range(1, 8)]     # D2: at most 3 tickets per turn
    assert continue_text(seven) == ("continue: open tickets T-1 (t1), T-2 (t2), T-3 (t3). 0 of 7 pass. "
                                    "Build only these, then stop with your final message."), continue_text(seven)
    assert continue_text(seven[5:]).startswith("continue: open tickets T-6 (t6), T-7 (t7). 0 of 2 pass."), continue_text(seven[5:])
    five = [dict(t, passes=True) for t in seven[:3]] + seven[3:]
    nine = [dict(good[0], id=f"T-{i}", title=f"t{i}") for i in range(1, 10)]   # D15: more than 8 tickets: 2 per turn
    assert continue_text(nine).startswith("continue: open tickets T-1 (t1), T-2 (t2). 0 of 9 pass."), continue_text(nine)
    assert continue_text(nine[:8]).startswith("continue: open tickets T-1 (t1), T-2 (t2), T-3 (t3). 0 of 8 pass."), continue_text(nine[:8])
    assert continue_text([dict(r, passes=True) for r in nine[:7]] + nine[7:]).startswith("continue: open tickets T-8 (t8), T-9 (t9). 7 of 9 pass.")
    far = [dict(t, risky=t["id"] == "T-3") for t in nine]                  # a risky ticket past the batch is not named
    for text in (continue_text(far), continue_text([dict(far[0], passes=True)] + far[1:2] + far[3:4] + far[2:3] + far[4:], review="T-1")):
        assert "is risky" not in text and "T-3" not in text, text
    assert continue_text(five).startswith("continue: open tickets T-4 (t4), T-5 (t5), T-6 (t6). 3 of 7 pass."), continue_text(five)
    second = [dict(seven[0], passes=True, risky=True), seven[1], dict(seven[2], risky=True)] + seven[3:]
    assert continue_text(second, review="T-1").startswith("continue: open tickets T-2 (t2), T-3 (t3). 1 of 7 pass."), "the risky stop holds"
    reviewer = "(reviewer) through the full check: every selftest passes"
    for line, warns in (("through the full check: every selftest passes", 1), ("run the Full Check before you set passes", 1),
                        (reviewer, 0), ("through tickets.py --selftest: the full checklist renders", 0),
                        ("through tickets.py --selftest: the bound that failed in the full check holds", 0)):   # 5.3: only names it
        got = [w for w in warnings([dict(good[0], acceptance=["through x: y", line])]) if "full check" in w]
        assert len(got) == warns and (not got or got[0].startswith("WARN T-1: ")), (line, got)
    import tempfile
    with tempfile.TemporaryDirectory() as run:                           # no hold: the queue of heavy.py keeps tests apart
        with open(os.path.join(run, "tickets.json"), "w") as f:
            json.dump(four, f)
        facts = os.path.join(run, "project.md")
        with open(facts, "w") as f:
            f.write("- Shared test resources: one Postgres; one at a time.\n")
        with open(os.path.join(run, "run.json"), "w") as f:
            json.dump({"PROJECT": facts}, f)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            main(["tickets.py", "continue", run, "--review", "T-1"])
        assert out.getvalue() == continue_text(four, review="T-1") + "\n" and "hold" not in out.getvalue().lower(), out.getvalue()
        with open(os.path.join(run, "run.json"), "w") as f:              # D4: the clock of prompt.py, from run.json
            json.dump({"START": 1000, "WAITS": [120, 30]}, f)
        # 2000 - 1000 - 150 = 850 s; budget 4 tickets x 600 s + 7200 s = 9600 s (no facts file, no full check time)
        for argv, want in (([], " Elapsed 850s / 9600s."), (["ELAPSED=5", "BUDGET=100"], " Elapsed 5s / 100s."),   # typed values win
                           (["ELAPSED=100", "BUDGET=21000"], " Elapsed 100s / 21000s."), (["ELAPSED=5"], " Elapsed 5s / 9600s.")):
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                main(["tickets.py", "continue", run, *argv], now=lambda: 2000)
            assert out.getvalue() == continue_text(four) .replace(" pass.", " pass." + want) + "\n", (argv, out.getvalue())
        for bad in (["100", "21000"], ["BUDGET=x"], ["FOO=1"], ["ELAPSED=-5"], ["ELAPSED"]):   # D14: refused with the usage text
            try:
                main(["tickets.py", "continue", run, *bad], now=lambda: 2000)
                raise AssertionError(f"must stop: {bad}")
            except SystemExit as x:
                assert x.code == __doc__, (bad, x.code)
        with open(os.path.join(run, "run.json"), "w") as f:              # D16: the owner's budget in run.json wins
            json.dump({"START": 1000, "WAITS": [120, 30], "BUDGET": 21000}, f)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            main(["tickets.py", "continue", run], now=lambda: 2000)
        assert out.getvalue() == continue_text(four).replace(" pass.", " pass. Elapsed 850s / 21000s.") + "\n", out.getvalue()
        with open(os.path.join(run, "run.json"), "w") as f:              # D17: weight 2 is 20 minutes, no weight 10
            json.dump({"START": 1000}, f)
        with open(os.path.join(run, "tickets.json"), "w") as f:
            json.dump([dict(four[0], weight=2)] + four[1:], f)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            main(["tickets.py", "continue", run], now=lambda: 2000)
        assert " Elapsed 1000s / 10200s." in out.getvalue(), out.getvalue()      # (2 + 1 + 1 + 1) x 600 s + 7200 s
        with open(os.path.join(run, "tickets.json"), "w") as f:
            json.dump(four, f)
        for body in ('{"START": 1000, "WAI', "[1]", ""):                  # run 17 D1: a damaged run.json stops continue
            with open(os.path.join(run, "run.json"), "w") as f:
                f.write(body)
            for argv in ([], ["ELAPSED=5", "BUDGET=100"], ["--review", "T-1"]):
                try:
                    main(["tickets.py", "continue", run, *argv])
                    raise AssertionError(f"must stop: {body!r}")
                except SystemExit as x:
                    assert str(x.code).startswith(os.path.join(run, "run.json") + " is damaged") and "\n" not in x.code, x.code
            assert open(os.path.join(run, "run.json")).read() == body
    here = os.path.dirname(os.path.abspath(__file__))
    tsx = '".ts' + 'x"'                                                  # written so this search does not find itself
    found = [n for n in sorted(os.listdir(here)) if n.endswith(".py") and tsx in open(os.path.join(here, n)).read()]
    assert found == ["tickets.py"] and set(JS) < CODE, found             # one list of JS/TS file types (R18)
    with tempfile.TemporaryDirectory() as run:
        with open(os.path.join(run, "tickets.json"), "w") as f:
            json.dump(four, f)
        for bad in (["--review=T-1"], ["--review", "T-9"], ["--review"]):    # refused, never ignored
            try:
                main(["tickets.py", "continue", run, *bad])
                raise AssertionError(f"must stop: {bad}")
            except SystemExit as x:
                assert x.code and x.code != 0, (bad, x.code)
        try:
            main(["tickets.py", "continue", run, "--review=T-1"])
        except SystemExit as x:
            assert x.code == __doc__, "--review=ID: the usage text"
    held = [{"name": "read", "qualifiedName": "Lsp::read"}, {"name": "f", "qualifiedName": "f"}]
    fake = lambda *a, timeout=120: subprocess.CompletedProcess(a, 0, json.dumps([{"node": n} for n in held]), "")
    with tempfile.TemporaryDirectory() as root:                          # a repo whose run R is <root>/.kiss/runs/r
        run = os.path.join(root, ".kiss", "runs", "r")
        os.makedirs(run)
        with open(os.path.join(run, "tickets.json"), "w") as f:
            json.dump([dict(good[0], symbols=["Lsp.read", "f", "made_here"]), dict(good[1], symbols=["Lsp::read"])], f)
        for index, want in ((False, ["symbol check skipped: no CodeGraph index in " + root]),
                            (True, ["WARN T-1: symbol made_here is not in the index (fine when the ticket creates it)"])):
            if index:
                os.makedirs(os.path.join(root, ".codegraph"))
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                try:
                    main(["tickets.py", "check", run], lookup=fake)
                except SystemExit as x:
                    assert x.code == 0, x.code                            # a WARN never fails the check
            assert out.getvalue().splitlines() == want + ["ok: 2 tickets, 0 pass"], out.getvalue()
        with open(os.path.join(run, "tickets.json"), "w") as f:            # the full-check WARN through check: exit 0
            json.dump([dict(good[0], acceptance=["through the full check: all pass"]), dict(good[1], acceptance=["(reviewer) through the full check: all pass"])], f)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            try:
                main(["tickets.py", "check", run], lookup=fake)
            except SystemExit as x:
                assert x.code == 0, x.code
        assert [l for l in out.getvalue().splitlines() if "full check" in l] == [
            "WARN T-1: acceptance line 1 asks the implementer for the full check, which the controller runs once at the end: "
            "mark it `(reviewer) ` or name the tests it means"], out.getvalue()
        with open(os.path.join(run, "tickets.json"), "w") as f:
            json.dump([dict(good[0], symbols=["Lsp.read", "f", "made_here"]), dict(good[1], symbols=["Lsp::read"])], f)
        with contextlib.redirect_stdout(io.StringIO()):
            main(["tickets.py", "freeze", run])
        called = []                                                      # after the freeze: no query, no symbol WARN
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            try:
                main(["tickets.py", "check", run], lookup=lambda *a, timeout=120: called.append(a) or fake(*a))
            except SystemExit as x:
                assert x.code == 0, x.code
        assert out.getvalue().splitlines() == ["ok: 2 tickets, 0 pass"] and called == [], (out.getvalue(), called)
    gone = lambda *a, timeout=120: (_ for _ in ()).throw(FileNotFoundError("codegraph"))
    assert unindexed([dict(good[0], symbols=["f"])], root="/no/such/repo", run=gone) == ["symbol check skipped: no CodeGraph index in /no/such/repo"]
    with tempfile.TemporaryDirectory() as root:                          # an index, but no codegraph on PATH
        os.makedirs(os.path.join(root, ".codegraph"))
        assert unindexed([dict(good[0], symbols=["f"])], root, gone) == ["symbol check skipped: codegraph did not run"]
    for argv in (["tickets.py"], ["tickets.py", "check"], ["tickets.py", "nope", "/no/such/run"]):   # the usage, no traceback
        try:
            main(argv)
            raise AssertionError(f"must stop: {argv}")
        except SystemExit as x:
            assert x.code == __doc__, (argv, x.code)
    def row(tid, *deps, files=None, weight=1):
        return dict({"id": tid, "title": tid.lower(), "spec": "s", "acceptance": ["a"], "passes": False, "weight": weight},
                    **({"depends_on": list(deps)} if deps else {}), files=files if files is not None else [tid])

    example = [row("T-1"), row("T-2", "T-1"), row("T-3"), row("T-4", "T-2"), row("T-5")]     # the owner's example
    assert plan(example)["lanes"] == [["T-1", "T-2", "T-4"], ["T-3", "T-5"]], plan(example)
    assert plan(example, one=True)["lanes"] == [[r["id"] for r in example]]
    assert plan_text(example, plan(example)).splitlines() == [
        "plan: 2 implementers, about 20 of 50 minutes of building saved (40%)",
        "implementer 1: T-1, T-2, T-4", "implementer 2: T-3, T-5"], plan_text(example, plan(example))
    assert plan_text(example, plan(example, True), True).splitlines()[0] == "plan: 1 implementer, as you asked"
    fork = [row("T-1"), row("T-2", "T-1"), row("T-3", "T-1"), row("T-4", "T-3"), row("T-5", "T-2")]
    assert plan(fork)["lanes"] == [["T-1", "T-2", "T-5"], ["T-3", "T-4"]], plan(fork)
    assert "T-3 starts after T-1 is merged" in plan_text(fork, plan(fork))
    same = [row("T-1", files=["a.py"]), row("T-2", files=["b.py"]), row("T-3", files=["./a.py", "c.py"]), row("T-4", files=["c.py"])]
    p = plan(same)
    lane_of = {t: n for n, ids in enumerate(p["lanes"]) for t in ids}
    assert needs(same)["T-3"] == {"T-1"} and needs(same)["T-4"] == {"T-3"} and lane_of["T-1"] == lane_of["T-3"] == lane_of["T-4"], p
    for first, second, want in (("skills/a/", "skills/a/x.py", {"T-1"}), ("skills/a/x.py", "skills/a", {"T-1"}),
                                ("skills", "skills/a/x.py", {"T-1"}), ("skills/a/b", "skills/a", {"T-1"}),
                                ("skills/a", "skills/ab.py", set()), ("skills/ab.py", "skills/a", set())):
        got = needs([row("T-1", files=[first]), row("T-2", files=[second])])["T-2"]
        assert got == want, (first, second, got)
    for chain, lanes, saved in ((81, 1, 19), (80, 2, 20)):              # 19% of 100 gives one implementer, 20% two
        rows = [row(f"T-{n}", *([f"T-{n - 1}"] if n else []), weight=3) for n in range(chain // 3)]
        if chain % 3:
            rows.append(row("T-90", rows[-1]["id"], weight=chain % 3))
        rows += [row(f"U-{n}") for n in range(100 - chain)]
        p = plan(rows)
        assert len(p["lanes"]) == lanes and p["one"] == 100 and p["could"] == chain, (chain, p)
        assert f"{saved}%" in plan_text(rows, p).splitlines()[0], plan_text(rows, p)
    blind = example[:4] + [dict(row("T-5"), files=[])]
    assert plan_text(blind, plan(blind)).splitlines()[-1] == "no files (nobody can see a collision with these before the merge): T-5"
    # one lane's next message: its own tickets only, a need of the other lane built and merged, none behind a review
    shared = [row("T-1"), row("T-2", "T-1"), row("T-3", "T-1"), row("T-4", "T-3"), row("T-5")]
    mine = ["T-3", "T-4", "T-5"]
    assert continue_text(shared, lane=mine).startswith("continue: open tickets T-5 (t-5). 0 of 5"), "T-1 is not built"
    built = [dict(shared[0], passes=True, risky=True)] + shared[1:]
    assert continue_text(built, lane=mine).startswith("continue: open tickets T-5 (t-5). 1 of 5"), "built, not merged"
    text = continue_text(built, lane=mine, there=lambda t: t == "T-1")
    assert text.startswith("continue: open tickets T-3 (t-3), T-4 (t-4), T-5 (t-5).") and "T-2" not in text, text
    text = continue_text(built, review=["T-1"], lane=mine, there=lambda t: True)
    assert text == ("continue: open tickets T-5 (t-5). 1 of 5 pass. Build only these, then stop with your final message; "
                    "do not start T-3, T-4 until the review of T-1 is done."), text
    assert continue_text(built, lane=["T-3", "T-4"]) == "", "all of the lane waits: no message"
    with tempfile.TemporaryDirectory() as tmp:
        run, w1, w2 = (os.path.join(tmp, n) for n in ("run", "w one", "w two"))
        os.makedirs(run)

        def git(cwd, *args):
            return subprocess.run(["git", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
                                  check=True, capture_output=True, text=True).stdout

        def say(*argv):
            out, err = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                main(["tickets.py", *argv])
            return out.getvalue(), err.getvalue()

        def put(rows):
            with open(os.path.join(run, "tickets.json"), "w") as f:
                json.dump(rows, f)

        put(shared)
        os.makedirs(w1)
        git(w1, "init", "-q", "-b", "one")
        git(w1, "commit", "-q", "--allow-empty", "-m", "base")
        git(w1, "worktree", "add", "-q", "-b", "two", w2)
        with open(os.path.join(run, "run.json"), "w") as f:
            json.dump({"W": w1, "W2": w2}, f)
        assert say("plan", run)[0].splitlines()[:3] == [
            "plan: 2 implementers, about 20 of 50 minutes of building saved (40%)", "implementer 1: T-1, T-2, T-5",
            "implementer 2: T-3, T-4"], say("plan", run)
        for bad, why in ((["pass", run, "T-1"], "name your worktree"), (["pass", run, "T-9", w1], "not a ticket id"),
                         (["pass", run, "T-1", tmp], "cannot read the HEAD"), (["continue", run, "--lane", "3"], "not a lane")):
            try:
                say(*bad)
                raise AssertionError(f"must stop: {bad}")
            except SystemExit as x:
                assert why in str(x.code), (bad, x.code)
        assert load(run) == shared, "a refused mark changes nothing"
        git(w1, "commit", "-q", "--allow-empty", "-m", "T-1")
        say("pass", run, "T-1", w1)
        assert load(run)[0]["passes"] and marks(run)["T-1"]["sha"] == git(w1, "rev-parse", "HEAD").strip()
        assert say("continue", run, "--lane", "2")[0] == "\n", "not merged yet: nothing to build"
        git(w2, "merge", "-q", "one")
        assert say("continue", run, "--lane", "2")[0].startswith("continue: open tickets T-3 (t-3), T-4 (t-4).")
        assert say("continue", run, "--lane", "1")[0].startswith("continue: open tickets T-2 (t-2), T-5 (t-5).")
        for argv in (["continue", run], ["continue", run, "--review", "T-3"]):   # two lanes: whose message?
            try:
                say(*argv)
                raise AssertionError(f"must stop: {argv}")
            except SystemExit as x:
                assert x.code == f"continue: with two implementers, name one: continue {run} --lane 1 or 2", x.code
        os.remove(os.path.join(run, "marks.json"))                      # unknown is not merged, and says so
        out, err = say("continue", run, "--lane", "2")
        assert "T-3" not in out and "cannot tell whether T-1 is merged" in err, (out, err)
        # 20 marks from two processes at once, and a stop in the middle of one
        os.remove(os.path.join(run, "lanes.json"))
        many = [row(f"T-{n}") for n in range(20)]
        put(many)
        code = ("import sys; sys.path.insert(0, sys.argv[1]); import tickets\n"
                "for n in range(int(sys.argv[3]), 20, 2): tickets.mark(sys.argv[2], f'T-{n}')")
        here = os.path.dirname(os.path.abspath(__file__))
        both = [subprocess.Popen([sys.executable, "-I", "-c", code, here, run, str(n)]) for n in (0, 1)]
        assert [p.wait(60) for p in both] == [0, 0]
        assert [r["passes"] for r in load(run)] == [True] * 20, load(run)
        put(many)
        kept = json.dump
        def cut(data, f, **kw):
            f.write("[{")
            raise KeyboardInterrupt
        json.dump = cut
        try:
            mark(run, "T-1")
            raise AssertionError("must stop")
        except KeyboardInterrupt:
            pass
        finally:
            json.dump = kept
        assert load(run) == many and not os.path.exists(os.path.join(run, "tickets.json.tmp"))
    # the offer of a remote proof: only with no answer in the facts file, a CI workflow and a known full check time
    kept = {k: os.environ.pop(k, None) for k in ("KISS_HEAVY_FREE_GB",)}
    with tempfile.TemporaryDirectory() as repo:
        run = os.path.join(repo, ".kiss", "runs", "r [1]")
        os.makedirs(run)
        facts = os.path.join(repo, ".kiss", "project.md")

        def said(body, free="24"):
            with open(facts, "w") as f:
                f.write(body)
            os.environ["KISS_HEAVY_FREE_GB"] = free
            return offer(run)

        ten, eleven = "- Full check time: 10 minutes\n", "- Full check time: 11 minutes\n"
        two = "- Heavy tests: `make e2e` 3 GB, `make ui` 2 GB, `browser` 9 GB\n"
        assert said(eleven) == "remote proof: no offer, the repo has no CI workflow"
        os.makedirs(os.path.join(repo, ".github", "workflows"))
        open(os.path.join(repo, ".github", "workflows", "ci.yml"), "w").close()
        assert said("- Merge: ask\n") == "remote proof: no offer, the facts file gives no `Full check time:`"
        assert said(ten) == "" and said(ten + two, "7") == "", "10 minutes and room for both"
        for body, free, why in ((eleven, "24", "the full check takes 11 minutes"),
                                (ten + two, "6.9", "cannot run beside another one"),
                                (ten + "- Heavy tests: `make e2e` 3 GB\n", "7.9", "cannot run beside another one"),
                                (ten + two + "- Shared test resources: one at a time\n", "24", "cannot run beside")):
            got = said(body, free)
            assert why in got and got.startswith("remote proof, ask the owner once"), (body, free, got)
            answers = [got.index(a) for a in (
                "yes, always (recommended)", "`Remote pushes: standing yes for <host>/<owner/name> <branch pattern>`",
                "the main branch, a tag and a release still ask", "yes, with a question at each run's tickets gate",
                "`Remote pushes: ask`", "no: `Remote proof: none (owner declined)`")]
            assert answers == sorted(answers) and "only that repo and that branch pattern" in got, got
            for named in ("machine minutes", "everyone who can read the remote repo", "the test of each ticket itself",
                          "the browser check of the reviewer"):
                assert named in got, (named, got)
        for line in ("- Remote proof: none (owner declined)\n", "- Remote proof: `scripts/ci.sh`\n"):
            assert said(eleven + line) == "", line
        os.remove(facts)
        assert offer(run).endswith("cannot be read")
        said(eleven)
        with open(os.path.join(run, "tickets.json"), "w") as f:
            json.dump(example, f)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            main(["tickets.py", "plan", run])
        assert out.getvalue().startswith("plan: 2 implementers") and "\nremote proof, ask the owner once" in out.getvalue()
        for line in ("Flake check:", "Heavy tests:"):                    # the gate shows what a missing facts line means
            assert f"\nWARN: the facts file has no `{line}` line: {prompt.FACTS[line]}\n" in out.getvalue(), out.getvalue()
        assert "no `Full check time:`" not in out.getvalue(), "a line that is there gives no WARN"
    os.environ.pop("KISS_HEAVY_FREE_GB")
    os.environ.update({k: v for k, v in kept.items() if v is not None})
    # a dry run of two lanes in a scratch repo, with no model
    import callcheck
    with tempfile.TemporaryDirectory() as tmp:
        run, w1, w2 = (os.path.join(tmp, n) for n in ("run", "w one", "w two"))
        os.makedirs(run)

        def git(cwd, *args):
            return subprocess.run(["git", "-C", cwd, *args], check=True, capture_output=True, text=True).stdout

        def commit(w, name, body, message):
            with open(os.path.join(w, name), "w") as f:
                f.write(body)
            git(w, "add", name)
            git(w, "commit", "-q", "-m", message)

        def merge_into(n):
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                try:
                    main(["tickets.py", "merge", run, n])
                except SystemExit as x:
                    return x.code, out.getvalue()

        def state(w):
            return git(w, "rev-parse", "HEAD"), git(w, "status", "--porcelain"), os.path.exists(
                os.path.join(git(w, "rev-parse", "--absolute-git-dir").strip(), "MERGE_HEAD"))

        os.makedirs(w1)
        git(w1, "init", "-q", "-b", "one")
        git(w1, "config", "user.name", "t")
        git(w1, "config", "user.email", "t@example.com")
        commit(w1, "a.py", "def area(x):\n    return x\n", "base")
        base = git(w1, "rev-parse", "HEAD").strip()
        git(w1, "worktree", "add", "-q", "-b", "two", w2)
        for name, data in (("run.json", {"W": w1, "BR": "one", "W2": w2, "BR2": "two", "START": 0}),
                           ("lanes.json", {"lanes": [["T-1"], ["T-2"]]}), ("tickets.json", [row("T-1"), row("T-2")])):
            with open(os.path.join(run, name), "w") as f:
                json.dump(data, f)
        commit(w1, "a.py", "def size(x):\n    return x\n", "lane one renames")
        commit(w2, "b.py", "from a import area\nprint(area(1))\n", "lane two calls")
        with open(os.path.join(w2, "b.py"), "a") as f:                # not stopped or not clean: refused
            f.write("\n")
        before = state(w2)
        code, out = merge_into("2")
        assert "is not clean" in code and state(w2) == before, code
        git(w2, "checkout", "-q", "b.py")
        git(w2, "checkout", "-q", "--detach")                        # not on its branch: refused
        before = state(w2)
        code, out = merge_into("2")
        assert "is on HEAD, not on two" in str(code) and state(w2) == before, (code, out)
        git(w2, "checkout", "-q", "two")
        real = subprocess.run                                        # a stop in the middle: nothing half merged
        def stopped(cmd, **kw):
            if "commit-tree" in cmd:
                raise KeyboardInterrupt
            return real(cmd, **kw)
        before = state(w2)
        subprocess.run = stopped
        try:
            merge_into("2")
            raise AssertionError("must stop")
        except KeyboardInterrupt:
            pass
        finally:
            subprocess.run = real
        assert state(w2) == before, state(w2)
        assert merge_into("2") == (0, "merged one into two\n")      # lane two stops: it takes lane one's commits
        assert merge_into("1") == (0, "merged two into one\n")      # the end: the run's branch holds all
        assert merge_into("1") == (0, "nothing new in two\n")
        log = git(w1, "log", "--format=%s").splitlines()
        assert [log.count(s) for s in ("base", "lane one renames", "lane two calls")] == [1, 1, 1], log
        assert git(w1, "status", "--porcelain") == git(w2, "status", "--porcelain") == ""
        listed = callcheck.check(w1, base + "..HEAD", lambda w, t: ("", "", ["codegraph: no definition named area"] * len(t), []))
        assert "b.py" in listed and "area" in listed, listed         # renamed in one lane, called in the other
        commit(w1, "c.txt", "one\n", "one writes c")
        commit(w2, "c.txt", "two\n", "two writes c")
        before = state(w2)
        code, out = merge_into("2")
        assert code == 3 and state(w2) == before and before[2] is False, (code, state(w2))
        assert out.startswith("Merge conflict: the other implementer's branch one does not merge into your branch two: c.txt. ") \
            and f"in {w2} run `git merge one`" in out, out
    # two tickets that name one file, the earlier one depending on the later: no file link against that, so no wait for ever
    ring = [row("T-1", "T-2", files=["a.py"]), row("T-2", files=["a.py"]),
            *(dict(row(f"T-{n}", *(["T-3"] if n > 3 else [])), passes=True) for n in (3, 4, 5, 6))]
    assert needs(ring)["T-1"] == {"T-2"} and needs(ring)["T-2"] == set(), needs(ring)
    said = continue_text(ring, lane=["T-1", "T-2"], there=lambda t: True)
    assert said.startswith("continue: open tickets T-2 (t-2), T-1 (t-1). "), said
    around = [row("T-1", "T-3", files=["a.py"]), row("T-2", files=["a.py", "b.py"]), row("T-3", files=["b.py"])]
    assert needs(around) == {"T-1": {"T-3"}, "T-2": {"T-1"}, "T-3": set()}, "no ring through a second file either"
    # with a lane, a ticket that only shares a file with a risky one waits for its review too
    risk = [dict(row("T-3", files=["c.py"]), passes=True, risky=True), row("T-5", files=["c.py"]), row("T-6", "T-5"), row("T-7")]
    said = continue_text(risk, review=["T-3"], lane=["T-5", "T-6", "T-7"], there=lambda t: True)
    assert said.startswith("continue: open tickets T-7 (t-7). ") and "do not start T-5, T-6 until" in said, said
    near = [row(f"T-{n}", *([f"T-{n - 1}"] if n else []), weight=3) for n in range(13)]                # a chain of 39,
    near += [row("T-20", "T-12", weight=2)] + [row(f"U-{n}") for n in range(10)]                        # then 2; 10 free
    line = plan_text(near, plan(near)).splitlines()[0]
    assert line == "plan: 1 implementer (a second one saves 19% of the build, under 20%)", line     # 10 of 51 is 19.6%
    # 40 tickets that all name one file and each need all before them: a search for a circle visits each ticket once
    full = [row(f"T-{n}", *(f"T-{m}" for m in range(n)), files=["a.py"]) for n in range(40)]
    calls = {"needs": 0, "after": 0}

    def count(frame, event, _):
        name = frame.f_code.co_name
        if event == "call" and name in calls:
            calls[name] += 1
            assert calls["after"] <= 40 * 40, "the search walks every path"

    sys.setprofile(count)
    try:
        said = continue_text(full, lane=[r["id"] for r in full])
    finally:
        sys.setprofile(None)
    assert calls["needs"] == 1 and said.startswith("continue: open tickets T-0 (t-0), "), (calls, said)
    print("tickets selftest ok")


def main(argv, lookup=cgcallers.call, now=time.time):
    if argv[1:] == ["--selftest"]:
        return selftest()
    if argv[1:] in (["--help"], ["-h"]):
        return print(__doc__)
    if len(argv) < 3 or argv[1] not in ("check", "freeze", "open", "plan", "pass", "merge", "continue"):
        sys.exit(__doc__)
    cmd, run = argv[1], argv[2]
    rows = load(run)
    if cmd == "check":
        orig = load(run, "tickets.orig.json") if os.path.exists(os.path.join(run, "tickets.orig.json")) else None
        bad = problems(rows, orig)
        root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(run))))   # <repo>/.kiss/runs/<run>
        warn = warnings(rows) + ([] if orig else unindexed(rows, root, lookup))   # symbols: before the freeze only
        print("\n".join(bad + warn) if bad else "\n".join(warn + [
            f"ok: {len(rows)} tickets, {len(rows) - len(open_tickets(rows))} pass"]))
        sys.exit(1 if bad else 0)
    if cmd == "freeze":
        assert not problems(rows), "fix `check` first"
        with open(os.path.join(run, "tickets.orig.json"), "w") as f:
            json.dump(rows, f, indent=1)
        print(f"frozen: {len(rows)} tickets")
    elif cmd == "open":
        print("\n".join(f"{r['id']}\t{r['title']}" for r in open_tickets(rows)))
    elif cmd == "plan":
        if argv[3:] not in ([], ["--one"]):
            sys.exit(__doc__)
        assert not problems(rows), "fix `check` first"
        one = argv[3:] == ["--one"]
        p = plan(rows, one)
        replace(os.path.join(run, "lanes.json"), p)
        print("\n".join(x for x in (plan_text(rows, p, one), *prompt.unset(facts_of(run)[1]), offer(run)) if x))
    elif cmd == "pass":
        if len(argv) not in (4, 5):
            sys.exit(__doc__)
        print(mark(run, *argv[3:]))
    elif cmd == "merge":
        if len(argv) != 4:
            sys.exit(__doc__)
        sys.exit(merge(run, argv[3]))
    elif cmd == "continue":
        flags, rest, args = {"--review": [], "--lane": []}, argv[:3], iter(argv[3:])
        for a in args:
            if a.startswith(("--review=", "--lane=")):
                sys.exit(__doc__)
            if a in flags:
                flags[a].append(next(args, ""))
            else:
                rest.append(a)
        review, argv = flags["--review"], rest
        for t in review:
            if t not in {r["id"] for r in rows}:
                sys.exit(f"--review {t!r}: not a ticket id")
        r = prompt.read_run(run) or {}
        lane, there = None, lambda tid: False
        if flags["--lane"]:
            lane, there = lane_of_run(run, flags["--lane"][0])
        elif len(lanes_of(run) or []) > 1:
            sys.exit(f"continue: with two implementers, name one: continue {run} --lane 1 or 2")
        # D14: ELAPSED= and BUDGET= read as prompt.py reads its values; a bare number or another word is refused
        words = argv[3:]
        if any("=" not in a for a in words):
            sys.exit(__doc__)
        typed = prompt.pairs(words)
        if set(typed) - {"ELAPSED", "BUDGET"} or not all(re.fullmatch(r"\d+", v) for v in typed.values()):
            sys.exit(__doc__)
        # typed values win; else the clock of prompt.py (D4), none without a start time; its budget reads run.json first
        e = int(typed["ELAPSED"]) if "ELAPSED" in typed else prompt.elapsed(r, now) if "START" in r else None
        b = int(typed["BUDGET"]) if "BUDGET" in typed else prompt.budget(run) if e is not None else None
        print(continue_text(rows, e, b, review, lane, there))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
