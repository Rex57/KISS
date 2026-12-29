#!/usr/bin/env python3
"""Print one filled prompt (SKILL.md); the controller gives it to a new subagent or sends it to a running one.

  python3 -I prompt.py start R KEY=VALUE ...                 write the run's values once to R/run.json, with
                                                             VERSION (the running plugin's), and WARN for each
                                                             facts line the run needs and PROJECT lacks; refused
                                                             when MAIN has a CodeGraph index and W has none
  python3 -I prompt.py <implementer|reviewer|severity|fix|recheck> R [KEY=VALUE ...]
  python3 -I prompt.py handoff R [ROLE=implementer|reviewer] ROUND=<n> [KEY=VALUE ...]   a new agent's prompt for fix
                                                             round n. implementer (the default): its standing rules
                                                             (no per-ticket steps), then the fix step's prompt of round
                                                             n; while tickets are open, its whole prompt, the fix
                                                             prompt, the continue text and a line that asks for both
                                                             reports, the fix round's first. reviewer: its standing
                                                             prompt, "Read R/progress.md first", the path of
                                                             review-<n>.md (fix-<n>.md in a round with no review,
                                                             an owner decision only), then round n's recheck prompt (FIX_BASE,
                                                             FIX_HEAD; HEAD defaults to FIX_HEAD)
  python3 -I prompt.py wait R <seconds>                      record one owner wait (a gate, a decision, a pause)
  python3 -I prompt.py budget R <seconds>                    record the owner's budget for the run (a budget gate)
  python3 -I prompt.py --selftest

start keys: W (worktree), BR (branch), SCR (scratch folder), MAIN (the main checkout, never touched), PROJECT (the
project facts file), TITLE, BASE, APP, BUDGET (the owner's budget in seconds, optional), and for a plan with two
implementers W2 and BR2 (the second one's worktree and branch). LANE=1 or LANE=2 on implementer, fix and handoff names
the implementer: implementer then also prints its first `tickets.py continue` line. `reviewer R LANE=n HEAD=..` reviews
that implementer's own commits, and with no LANE the merged whole. A ROUND of the form l<n> (l1, l2-2) is the lane's: it
names the lane's files and implies LANE=n. A step takes only the values that change per call: HEAD, ROUND,
FIX_BASE, FIX_HEAD, ELAPSED (a call value wins over run.json). A step reads its file by a fixed name in R: severity
review-<ROUND>.md (the reviewer's findings; with a
second reviewer, review-<ROUND>b.md too, both in one sort), fix fix-<ROUND>.md (the fix list), recheck answer-<ROUND>.md (the
implementer's answer); the sort writes sort-<ROUND>.json. Filled here: HB (the skill folder) and CLOCK (ELAPSED and
BUDGET, in seconds: "Time: elapsed 340s of a 1200s budget.", then what an agent past it does), COPY and DROP (how an agent makes and removes its own copy of W: a git worktree, or a
clone by the facts file's `Review copy:` line). With no ELAPSED in the call, ELAPSED is now minus the
START that `start` wrote in run.json minus each recorded wait (no START: no clock). The budget is the call's BUDGET,
else run.json's (from `start` or `budget`), else 10 minutes x the sum of the ticket weights in R/tickets.json (1 to
3, default 1) plus 2 hours for the reviews and fix rounds, plus three times the
facts file's `Full check time:` minutes when it has that line. A value the template
needs that neither run.json nor the call gives is an error that names it. A damaged run.json stops every command, which
names it and leaves it as it is. Every call prints a line on stderr when
a KISS version folder beside the running one holds a higher version (in its manifest).
"""
import glob, json, os, re, string, subprocess, sys, time

HB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(HB))   # the plugin; in a plugin cache, its version folder
MANIFESTS = (".claude-plugin/plugin.json", ".codex-plugin/plugin.json", "gemini-extension.json", ".antigravity-plugin/plugin.json")
FACTS = {"Full check time:": "the budget adds no time for the full check",
         "Merge:": "the merge gate asks", "After merge:": "a later commit asks", "Flake check:": "the close starts no flake check",
         "Shared test resources:": "this project's heavy tests may run beside each other",
         "Heavy tests:": "only the checks of a resource that is \"one at a time\" wait in the queue"}   # each line `unset` warns on, and what no line means (D8)
T = os.path.join(HB, "templates")
PER_TICKET_S, REVIEW_S = 600, 7200
STEPS = ("implementer", "reviewer", "severity", "fix", "recheck")
START_KEYS = {"W", "BR", "SCR", "MAIN", "PROJECT", "TITLE", "BASE", "APP", "BUDGET", "W2", "BR2"}
WAIT_FORM = "wait R <seconds>: a whole number of seconds the owner took (a gate, a decision, a pause); before `start` it goes to PRE_WAITS"
BUDGET_FORM = "budget R <seconds>: the run's whole budget, a whole number of seconds the owner set (a budget gate), after `start`"
# implementer.md's steps that hold for a fix too (the build, its test, the tests to run); the commit step is per ticket
HANDOFF_STEPS = ("1", "2", "3")
BOTH = ("Do the fix round above first, then build the tickets the continue line names; end with one message that holds "
        "both reports, the fix round's first.")
RECHECK_ONLY = "Do only the recheck below: the prompt above is your standing rules; end with the recheck's json block."
ROLES = ("implementer", "reviewer")
# a line that orders the run of the full check (5.3), not one that only names the check a failure came from
# at a line's or a clause's start: after a list mark, an id ("F2:"), ":", ";", ",", "then", "and" or "please"
FULL_CHECK_ORDER = re.compile(r"(?:^|[:;,]|\bthen\b|\band\b|\bplease\b)\s*(?:[-*]\s+|\d+[.)]\s+)?(?:[A-Z]+-?\d+:\s*)?"
                              r"(?:re-?run|run|start|through)\s+(?:(?:the|a)\s+)?full check\b", re.I | re.M)
FILES = {"severity": ("FINDINGS", "review-{}.md"), "fix": ("FINDINGS", "fix-{}.md"), "recheck": ("ANSWER", "answer-{}.md")}


def read_run(R):
    """R/run.json, or None with no file; a damaged one (no JSON object, or no readable file) stops the command and stays as it is."""
    path = os.path.join(R, "run.json")
    try:
        with open(path) as f:
            run = json.load(f)
        why = "" if isinstance(run, dict) else "no JSON object"
    except FileNotFoundError:
        return None
    except OSError as e:
        why = e.strerror or str(e)
    except ValueError as e:
        why = str(e)
    if why:
        sys.exit(f"{path} is damaged ({why}); it is unchanged: move it away and run `prompt.py start {R} KEY=VALUE ...` again")
    return run


def budget(run):
    """Seconds for a run: run/run.json's BUDGET when the owner set one (D16); else 10 min x the sum of the ticket
    weights in run/tickets.json (a ticket without one counts 1; D17), plus 2 h, plus three times the facts file's full check time
    (the close and two fix rounds; D18)."""
    r = read_run(run) or {}
    if "BUDGET" in r:
        return int(r["BUDGET"])
    with open(os.path.join(run, "tickets.json")) as f:
        s = PER_TICKET_S * sum(t.get("weight", 1) for t in json.load(f)) + REVIEW_S
    try:
        with open(r["PROJECT"]) as p:
            m = re.search(r"^\W*Full check time:\s*(\d+)", p.read(), re.M)
    except (OSError, KeyError, TypeError):
        m = None
    return s + 3 * 60 * int(m.group(1)) if m else s


def elapsed(run, now=time.time):
    """The run's clock (D4): seconds since run["START"], less the owner waits."""
    return max(0, int(now() - run["START"] - sum(run.get("WAITS", []))))


def indexed(folder):
    """The folder has a CodeGraph index of its own."""
    return os.path.isfile(os.path.join(folder, ".codegraph", "codegraph.db"))


def graph_keys(step, keys):
    """INDEX, the tail of the copy command: it indexes the copy and prints the callers of what the step's commits changed;
    GRAPH, what to do with that. Both are empty when W has no index: the project does not use CodeGraph."""
    if not indexed(keys.get("W") or ""):
        return {"INDEX": "", "GRAPH": ""}
    new = f"{keys.get('SCR')}/<name>"
    base, head = (keys.get(k) for k in (("FIX_BASE", "FIX_HEAD") if step == "recheck" else ("BASE", "HEAD")))
    return {"INDEX": f' && codegraph init "{new}" </dev/null >/dev/null && python3 -I "{keys["HB"]}/scripts/callcheck.py" -p "{new}" {base}..{head}',
            "GRAPH": "Give that command a 10-minute timeout: it also makes a CodeGraph index of your copy, and prints the callers of each "
                     "function that the commits removed, renamed or re-signed: check each caller line that is not a namesake. For a shared "
                     f'function with a changed body, check the callers that `codegraph callers -p "{new}" --limit 100 <function>` lists; for code '
                     f'you do not know, ask `codegraph explore -p "{new}" "<names>"`. '}


def copy_keys(keys):
    """COPY, the command that makes an agent's own copy of W (the commit follows it), and DROP, the sentence that removes it: a
    detached git worktree, or a clone when the facts file says `Review copy: clone (<why>)` (its tests change git state; D2)."""
    W, new = keys.get("W"), f"{keys.get('SCR')}/<name>"
    try:
        with open(keys["PROJECT"]) as p:
            clone = re.search(r"^\W*Review copy:[ \t*`]*clone\b", p.read(), re.M)
    except (OSError, KeyError):
        clone = None
    if clone:
        return {"COPY": f'git clone -q "{W}" "{new}"; git -C "{new}" checkout -q --detach', "DROP": ""}
    return {"COPY": f'git -C "{W}" worktree add -q --detach "{new}"',
            "DROP": f'Before you stop, remove each copy: first `find "{new}" -type d ! -perm -200 -exec chmod u+w {{}} +` (a '
                    f'read-only folder stops the remove half-way), then `git -C "{W}" worktree remove --force "{new}"` '
                    "(`--force`, because a test may leave files in it; only on a copy you made)."}


def fill(step, keys, text=None):
    text = text if text is not None else open(os.path.join(T, step + ".md")).read()
    keys = dict(keys)
    keys.setdefault("HB", HB)
    keys.setdefault("LANE", "")
    keys.setdefault("SCOPE", "")
    e, b = keys.pop("ELAPSED", None), keys.pop("BUDGET", None)
    if e is not None and b is None and "R" in keys:
        b = budget(keys["R"])
    keys["CLOCK"] = (f"Time: elapsed {e}s of a {b}s budget. Past the budget, finish this step and report: the controller holds "
                     "the budget gate.") if e is not None and b is not None else ""
    keys.update(copy_keys(keys), **graph_keys(step, keys))
    names = set(re.findall(r"\$\{?([A-Z_]+)", text))
    missing = sorted(names - set(keys))
    if missing:
        sys.exit(f"{step}: missing {', '.join(missing)}")
    return string.Template(text).substitute(keys)


def pairs(args):
    bad = [a for a in args if "=" not in a]
    if bad:
        sys.exit(f"not KEY=VALUE: {' '.join(bad)}")
    return dict(a.split("=", 1) for a in args)


def version_key(name):
    """A sort key for a version folder name (a prerelease ranks below its release), or None for any other name."""
    m = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?", name)
    if not m:
        return None
    pre = [(0, int(x), "") if x.isdigit() else (1, 0, x) for x in (m.group(4) or "").split(".") if x]
    return tuple(int(x) for x in m.group(1, 2, 3)) + (not pre, pre)


def version(root):
    """The running plugin's version from the first manifest it has (all four carry the same one), or None."""
    for m in MANIFESTS:
        try:
            with open(os.path.join(root, m)) as f:
                return json.load(f)["version"]
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return None


def newer(root):
    """The line for stderr when a sibling of the running plugin's version folder holds a higher version (D10);
    nothing for a plugin with no manifest."""
    run = os.path.basename(root)
    if version_key(run) is None or version(root) is None:
        return ""
    up = os.path.dirname(root)
    vs = [v for v in os.listdir(up) if version_key(v) and version_key(v) > version_key(run) and version(os.path.join(up, v))]
    best = max(vs, key=version_key, default=None)
    return f"KISS {best} is installed; this session runs {run}: start the run in a new session" if best else ""


def save(R, run):
    """Write R/run.json whole: a temporary file, then a rename, so an interrupted write keeps the old file."""
    path = os.path.join(R, "run.json")
    tmp = path + ".tmp"
    try:
        with open(tmp, "w") as f:
            json.dump(run, f, indent=1)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def start(R, values, root=ROOT, now=time.time):
    unknown = sorted(set(values) - START_KEYS)
    if unknown:
        sys.exit(f"start: unknown keys {', '.join(unknown)} (known: {', '.join(sorted(START_KEYS))})")
    if "BUDGET" in values:
        if not re.fullmatch(r"[1-9]\d*", values["BUDGET"]):
            sys.exit(f"start: BUDGET is a positive whole number of seconds, not {values['BUDGET']!r}")
        values = dict(values, BUDGET=int(values["BUDGET"]))
    v = version(root) or "unknown"
    old = read_run(R) or {}
    W, MAIN = values.get("W"), values.get("MAIN")
    for w in (W, values.get("W2")):                 # CodeGraph then answers for w from MAIN's index, with no warning
        if w and MAIN and indexed(MAIN) and not indexed(w):
            sys.exit(f'start: {w} has no CodeGraph index of its own: run `codegraph init "{w}" </dev/null`, then start again')
    # a second start (new values) keeps the run's start time, its waits and the owner's budget: the clock goes on
    kept = {k: old[k] for k in ("BUDGET", "PRE_WAITS") if k in old}
    save(R, dict(kept, **values, VERSION=v, START=old.get("START", now()), WAITS=old.get("WAITS", [])))
    return "\n".join([f"wrote {os.path.join(R, 'run.json')}: {', '.join(sorted(values))}, VERSION {v}"] + unset(values.get("PROJECT", "")))


def unset(project):
    """A WARN for each line of FACTS that the facts file lacks, with what no line means (also in `tickets.py plan`)."""
    try:
        with open(project) as p:
            text = p.read()
    except (OSError, ValueError):
        return [f"WARN: no facts file at {project or '(no PROJECT)'}"]
    return [f"WARN: the facts file has no `{line}` line: {meaning}" for line, meaning in FACTS.items()
            if not re.search(r"^\W*" + re.escape(line), text, re.M)]


def wait(R, args):
    """Record one owner wait in R/run.json; the clock leaves it out (D4, D10)."""
    if len(args) != 1 or not re.fullmatch(r"\d+", args[0]):
        sys.exit(f"usage: {WAIT_FORM}")
    path = os.path.join(R, "run.json")
    run = read_run(R) or {}
    key = "WAITS" if "START" in run else "PRE_WAITS"     # D10: a wait before START is already outside the clock
    run[key] = run.get(key, []) + [int(args[0])]
    save(R, run)
    return f"recorded a wait of {args[0]}s in {path} ({key}): {sum(run.get('WAITS', [])) + sum(run.get('PRE_WAITS', []))}s of owner waits in all"


def set_budget(R, args):
    """Record the owner's budget in R/run.json (D16): every later prompt, `tickets.py continue` and `metrics.py --record`
    read it before the computed one."""
    if len(args) != 1 or not re.fullmatch(r"[1-9]\d*", args[0]):
        sys.exit(f"usage: {BUDGET_FORM}")
    path = os.path.join(R, "run.json")
    run = read_run(R) or {}
    if "START" not in run:
        sys.exit(f"no start time in {path}: run `prompt.py start` first; usage: {BUDGET_FORM}")
    run["BUDGET"] = int(args[0])
    try:
        save(R, run)
    except OSError as e:
        sys.exit(f"budget: cannot write {path}: {e.strerror or e}; it is unchanged")
    return f"recorded a budget of {args[0]}s in {path}"


def handoff_text():
    """The head of a fix round's handoff: implementer.md's paragraphs before its per-ticket steps (not its first) and
    its HANDOFF_STEPS, renumbered; read from the template, never copied."""
    head, steps = open(os.path.join(T, "implementer.md")).read().split("For each open ticket:\n", 1)
    items = [i for i in re.split(r"\n(?=\d+\. )", steps.split("\n\n", 1)[0].strip()) if i.split(". ", 1)[0] in HANDOFF_STEPS]
    return ("Read `$R/progress.md` first: you are a new implementer of $TITLE, for fix round $ROUND, and that file holds "
            "the work so far.\n\n" + "\n\n".join(head.strip().split("\n\n")[1:]) + "\n\nFor each item of the fix list below:\n"
            + "\n".join(f"{n}. {i.split('. ', 1)[1]}" for n, i in enumerate(items, 1)) + "\n")


def second_list(R, n):
    """The path of round n's second review (a risky run's final review has two reviewers), or None."""
    path = os.path.join(R, f"review-{n}b.md")
    return path if os.path.exists(path) else None


def lane_keys(step, R, keys):
    """The values of one implementer of two (LANE): its worktree, branch and scratch folder, and the LANE sentences."""
    n = keys.pop("LANE", None)
    lanes = tickets_module().lanes_of(R)
    two = len(lanes or []) == 2
    if n is None:
        if two and step == "implementer":
            sys.exit("implementer: this run has two implementers: name one with LANE=1 or LANE=2")
        return
    if not two or n not in ("1", "2"):
        sys.exit(f"{step}: LANE={n}: {os.path.join(R, 'lanes.json')} plans {len(lanes or [1])} implementer(s)")
    if n == "2":
        missing = [k for k in ("W2", "BR2") if k not in keys]
        if missing:
            sys.exit(f"{step}: missing {', '.join(missing)}: give them to `prompt.py start`")
        keys["W"], keys["BR"] = keys["W2"], keys["BR2"]
    keys["SCR"] = os.path.join(keys.get("SCR", ""), f"implementer{n}", "")
    keys["LANE"] = (f" You are implementer {n} of 2: your tickets are {', '.join(lanes[int(n) - 1])} and no others. The other "
                    "implementer builds the rest in its own worktree at the same time, so an open ticket in this prompt means "
                    f"one of yours; never build or mark one of its tickets. Append to {R}/progress.md with `>>` in one command, "
                    "never by rewriting the file. Between your turns the controller merges its finished commits into your branch.")


def review_scope(R, run, call, keys):
    """SCOPE, the sentences of a review in a run with two implementers, and its folders; "" with one implementer and for a
    risky ticket's own review (BASE in the call)."""
    n = keys.pop("LANE", None)
    tickets = tickets_module()
    lanes = tickets.lanes_of(R)
    if len(lanes or []) != 2:
        if n:
            sys.exit(f"reviewer: LANE={n}: {os.path.join(R, 'lanes.json')} plans {len(lanes or [1])} implementer(s)")
        return
    solo = "BASE" in call
    missing = [k for k in ("W2", "BR2") + (() if solo else ("HEAD",)) if k not in keys]
    if missing:
        sys.exit(f"reviewer: missing {', '.join(missing)}")
    if n not in (None, "1", "2"):
        sys.exit(f"reviewer: LANE={n}: 1 or 2")
    if solo:                        # a risky ticket's own review: only the folder and the branch of its implementer
        if n == "2":
            keys["W"], keys["BR"] = keys["W2"], keys["BR2"]
        return

    def own(w, head, *form):
        """One implementer's own commits: the merges of the other one's work are not on its first-parent line."""
        args = ["git", "-C", w, "log", "--first-parent", "--no-merges", "--reverse", *form, f"{keys['BASE']}..{head}"]
        p = subprocess.run(args, capture_output=True, text=True)
        if p.returncode:
            sys.exit(f"reviewer: cannot read the commits ({p.stderr.strip()})")
        return p.stdout.split("\n")

    rows = tickets.load(R)
    if n:
        if n == "2":
            keys["W"], keys["BR"] = keys["W2"], keys["BR2"]
        keys["SCR"] = os.path.join(keys.get("SCR", ""), f"review-l{n}", "")
        commits = ", ".join(x for x in own(keys["W"], keys["HEAD"], "--format=%h") if x)
        keys["SCOPE"] = (f" This is the review of implementer {n} of 2. Review only its tickets, {', '.join(lanes[int(n) - 1])}, "
                         f"and only its own commits: {commits} (`git show` each one). The other commits of that range are the "
                         "other implementer's and have their own review. An acceptance line that needs a ticket of the other "
                         "one is the final review's: name it in cannot_check.")
        return
    one, two = (set(x for x in own(keys["W"], head, "--name-only", "--format=") if x) for head in (keys["HEAD"], keys["BR2"]))
    both = ", ".join(sorted(one & two)) or "none"
    lane_of = {t: i for i, ids in enumerate(lanes) for t in ids}
    cross = ", ".join(f"{t} needs {d}" for t, ds in tickets.needs(rows).items() for d in sorted(ds)
                      if lane_of.get(t) != lane_of.get(d)) or "none"
    fixes = ", ".join(sorted(glob.glob(os.path.join(glob.escape(R), "fix-l*.md")))) or "none yet"
    mine = ", ".join(r["id"] for r in rows if any(a.startswith("(reviewer) ") for a in r.get("acceptance") or []))
    # no automatic test covers such a line, so a later change of the other implementer can break it unseen
    looks = f", and each `(reviewer)` acceptance line of {mine}, again in the merged product" if mine else ""
    check = ("A ticket of this run is risky: check every acceptance line in the product again." if any(r.get("risky") for r in rows)
             else "In the product check only these, and write `not checked` for the other tickets: what both implementers "
                  f"touched, the acceptance lines that need both, and each fix of the two reviews{looks}. This replaces the line "
                  "below that checks each ticket's acceptance.")
    keys["SCOPE"] = (f" This is the final review of a run with two implementers, at the merged head {keys['HEAD']}; each one's "
                     f"tickets had a review of their own. Read the whole diff. Files that both changed: {both}. Tickets that "
                     f"need one of the other implementer: {cross}. Fix lists of the two reviews: {fixes}. {check}")


def tickets_module():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import tickets   # here, not at the top: tickets.py imports this file
    return tickets


def lane_message(R, n):
    """The first or next `continue` line of implementer n, or "" while each of its tickets waits."""
    tickets = tickets_module()
    lane, there = tickets.lane_of_run(R, n)
    return tickets.continue_text(tickets.load(R), lane=lane, there=there)


def handoff(R, keys, call, now=time.time):
    """A new agent's prompt for fix round ROUND. ROLE=implementer (the default): the implementer's standing rules, then
    the round's fix prompt; while tickets are open, its whole prompt instead of the standing rules, and after the fix
    prompt the continue text and BOTH. ROLE=reviewer: its standing prompt, the progress line, its last findings file (the
    fix list in a round of owner decisions only) and the round's recheck prompt (HEAD defaults to FIX_HEAD)."""
    role = keys.pop("ROLE", "implementer")
    if role not in ROLES:
        sys.exit(__doc__)
    if "ROUND" not in keys:
        sys.exit("handoff: missing ROUND")
    if role == "reviewer":
        files = [os.path.join(R, f"{name}-{keys['ROUND']}.md") for name in ("review", "fix")]
        p = next((f for f in files if os.path.isfile(f)), None)
        if p is None:
            sys.exit(f"handoff: missing {' and '.join(files)}")
        second = second_list(R, keys["ROUND"])
        if second:
            p += f" (the second reviewer's: {second})"
        call = dict(call, HEAD=call.get("HEAD", call.get("FIX_HEAD", "")))
        return "\n".join([prompt("reviewer", R, call, now), f"Read `{R}/progress.md` first: it is the record of the work so far.",
                          f"Your last findings: {p}", RECHECK_ONLY, "", prompt("recheck", R, call, now)])
    tickets = tickets_module()
    try:
        rows = tickets.load(R)
    except (OSError, ValueError):
        rows = []
    n = call.get("LANE")
    if n:
        lane = tickets.lanes_of(R)[int(n) - 1]
        mine = [r for r in rows if r["id"] in lane]
    head = fill("handoff", keys, handoff_text())
    if not tickets.open_tickets(mine if n else rows):
        return head + "\n" + prompt("fix", R, call, now)
    return (head.split("\n\n", 1)[0] + "\n\n" + prompt("implementer", R, call, now) + "\n" + prompt("fix", R, call, now)
            + "\n" + (lane_message(R, n) if n else tickets.continue_text(rows)) + "\n" + BOTH + "\n")


def report(step, path):
    """A saved list or report. An empty file (a refused `metrics.py --last > file` leaves one) is no report."""
    with open(path) as f:
        text = f.read().strip()
    if not text:
        sys.exit(f"{step}: empty {path}")
    return text


def prompt(step, R, call, now=time.time):
    """The step's template filled from R/run.json, the call's values and the step's fixed-name file."""
    run = read_run(R)
    if run is None:
        sys.exit(f"no {os.path.join(R, 'run.json')}: run `prompt.py start {R} KEY=VALUE ...` first")
    lane_round = re.fullmatch(r"l([12])(?:-\d+)?", call.get("ROUND", ""))     # the files of a lane's review: l1, l2-2
    if lane_round:
        if call.get("LANE", lane_round.group(1)) != lane_round.group(1):
            sys.exit(f"{step}: ROUND={call['ROUND']} is implementer {lane_round.group(1)}'s, not LANE={call['LANE']}")
        call = dict(call, LANE=lane_round.group(1))
    keys = dict(run, **call, R=R)
    if "ELAPSED" not in call and "START" in keys:           # D4: no ELAPSED typed by hand
        keys["ELAPSED"] = elapsed(keys, now)
    if step in ("implementer", "fix", "handoff") and keys.get("ROLE", "implementer") == "implementer":
        lane_keys(step, R, keys)
    if step == "reviewer":
        review_scope(R, run, call, keys)
    if step == "handoff":
        return handoff(R, keys, call, now)
    if step in FILES:
        if "ROUND" not in keys:
            sys.exit(f"{step}: missing ROUND")
        name, pattern = FILES[step]
        p = os.path.join(R, pattern.format(keys["ROUND"]))
        if not os.path.isfile(p):
            sys.exit(f"{step}: missing {p}")
        keys[name] = report(step, p)
        second = second_list(R, keys["ROUND"])
        if step == "severity" and second:
            keys[name] = ("two reviewers' lists; sort them as one list: a fault that both found is one finding, and each id "
                          f"of the second list takes the suffix b (F1b).\n\nFirst list:\n{keys[name]}\n\nSecond list:\n{report(step, second)}")
        if step == "fix" and FULL_CHECK_ORDER.search(keys[name]):   # the implementer never runs it (T-7)
            print("WARN: the fix list asks for the full check: the controller runs it once at the end; name the tests instead",
                  file=sys.stderr)
    return fill(step, keys)


def main(argv, root=ROOT, now=time.time):
    if argv[1:] == ["--selftest"]:
        return selftest()
    if argv[1:] in (["--help"], ["-h"]):
        return print(__doc__)
    if len(argv) < 3 or argv[1] not in ("start", "wait", "budget", "handoff") + STEPS or "=" in argv[2]:
        sys.exit(__doc__)
    if argv[1] == "wait":
        return print(wait(os.path.abspath(argv[2]), argv[3:]))
    if argv[1] == "budget":
        return print(set_budget(os.path.abspath(argv[2]), argv[3:]))
    step, R, values = argv[1], os.path.abspath(argv[2]), pairs(argv[3:])
    warn = newer(root)
    if warn:
        print(warn, file=sys.stderr)
    text = start(R, values, root, now) if step == "start" else prompt(step, R, values, now)
    if step == "implementer" and "LANE" in values:
        message = lane_message(R, values["LANE"])
        if not message:
            sys.exit(f"implementer {values['LANE']} has nothing to build yet: start it after a merge gives "
                     f"`tickets.py continue {R} --lane {values['LANE']}` a line")
        text += "\n" + message
    print(text)


def selftest():
    import contextlib, io, subprocess, tempfile

    def run(*argv):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            main(["prompt.py", *argv])
        return buf.getvalue()

    def stops(*argv):
        try:
            run(*argv)
        except SystemExit as x:
            return str(x)
        raise AssertionError(f"must stop: {argv}")

    with tempfile.TemporaryDirectory() as R:
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": f"T-{i}"} for i in range(11)], f)
        assert budget(R) == 13800, "11 tickets: 3 h 50 min"
        assert stops("implementer", R).startswith("no "), "a step before start stops"
        run("start", R, "W=/w", "BR=b", "SCR=/s", "MAIN=/m", "PROJECT=/w/.kiss/project.md", "TITLE=Run 9", "BASE=abc",
            "APP=start it on port 1")
        assert json.load(open(os.path.join(R, "run.json")))["TITLE"] == "Run 9", "start writes run.json"
        assert "unknown keys HEAD" in stops("start", R, "HEAD=x"), "a per-call key is not a run value"
        assert stops("implementer", "W=/w") == __doc__, "the KEY=VALUE-only form is gone"
        for name, body in (("review-1.md", '{"findings": ["REVIEW-ONE"]}'), ("fix-1.md", "FIX-LIST-ONE"),
                           ("answer-1.md", "ANSWER-ONE")):
            with open(os.path.join(R, name), "w") as f:
                f.write(body)
        out = run("implementer", R, "ELAPSED=340", "BUDGET=1200")
        rv = run("reviewer", R, "HEAD=def")
        loop = {"severity": run("severity", R, "ROUND=1"), "fix": run("fix", R, "ROUND=1", "ELAPSED=5"),
                "recheck": run("recheck", R, "ROUND=1", "FIX_BASE=a1", "FIX_HEAD=b2")}
        for step, text in [("implementer", out), ("reviewer", rv)] + list(loop.items()):
            assert not re.search(r"\$[A-Z_]+", text), (step, "a $NAME is left")
            assert "Run 9" in text or step == "recheck", (step, "the title from run.json")
        assert "Time: elapsed 340s of a 1200s budget." in out and "/w/.kiss/project.md" in out
        assert "of a 13800s budget" in loop["fix"], "the budget from R/tickets.json"
        for step in ("implementer", "reviewer", "fix", "recheck"):          # T-8: past the budget, the agent's part is to finish
            text = run(step, R, "HEAD=def", "ROUND=1", "FIX_BASE=a1", "FIX_HEAD=b2", "ELAPSED=9999", "BUDGET=1200")
            assert text.count("Time: elapsed 9999s of a 1200s budget. Past the budget, finish this step and report: the "
                              "controller holds the budget gate.") == 1, (step, text[:600])
        assert "REVIEW-ONE" in loop["severity"] and "FIX-LIST-ONE" in loop["fix"] and "ANSWER-ONE" in loop["recheck"]
        assert "a1..b2" in loop["recheck"] and "abc..def" in rv and "start it on port 1" in rv
        assert "HEAD" in stops("reviewer", R), "a value missing from both stops with its name"
        assert "missing ROUND" in stops("fix", R) and "review-2.md" in stops("severity", R, "ROUND=2")
        for name, body in (("review-t1.md", "REVIEW-T1"), ("fix-t1.md", "FIX-T1"), ("answer-t1.md", "ANSWER-T1")):
            with open(os.path.join(R, name), "w") as f:    # a risky ticket's solo review: ROUND=t<n> (feedback 1.1)
                f.write(body)
        solo = {"severity": run("severity", R, "ROUND=t1"), "fix": run("fix", R, "ROUND=t1"),
                "recheck": run("recheck", R, "ROUND=t1", "FIX_BASE=a1", "FIX_HEAD=b2")}
        assert "REVIEW-T1" in solo["severity"] and os.path.join(R, "sort-t1.json") in solo["severity"], solo["severity"]
        assert "FIX-T1" in solo["fix"], solo["fix"]
        assert "ANSWER-T1" in solo["recheck"] and "review-t2" not in solo["recheck"], solo["recheck"]
        # D8: the second reviewer of a risky run writes review-<n>b.md: one severity pass takes both lists
        with open(os.path.join(R, "review-1b.md"), "w") as f:
            f.write("REVIEW-SECOND")
        both = run("severity", R, "ROUND=1")
        assert both.index("REVIEW-ONE") < both.index("REVIEW-SECOND") and both.count("sort them as one list") == 1, both
        assert os.path.join(R, "sort-1.json") in both and "REVIEW-SECOND" not in run("severity", R, "ROUND=t1"), both
        os.remove(os.path.join(R, "review-1b.md"))
        assert "sort them as one list" not in run("severity", R, "ROUND=1"), "one reviewer: its list as it is"
        for text, want in ((loop["recheck"], "1"), (solo["recheck"], "t1")):   # fix round 1, F5: valid JSON for every ROUND
            form = next(x for x in text.splitlines() if x.startswith('{"round"'))
            assert json.loads(form)["round"] == want, form
        printed = {f"{s} {n}": t for n, d in (("1", loop), ("t1", solo)) for s, t in d.items()}   # look back L1 (F13)
        printed.update({"implementer": out, "reviewer": rv})
        with open(os.path.join(R, "tickets.json"), "w") as f:        # the handoff reads each ticket's passes
            json.dump([{"id": f"T-{i}", "title": "a ticket", "passes": i < 10} for i in range(11)], f)
        for n in ("1", "t1"):
            printed[f"handoff implementer {n}"] = run("handoff", R, "ROUND=" + n, "ROLE=implementer")
            printed[f"handoff reviewer {n}"] = run("handoff", R, "ROUND=" + n, "ROLE=reviewer", "FIX_BASE=a1", "FIX_HEAD=b2")
        seen = {}
        for step, text in printed.items():          # every printed JSON form parses once its placeholders are rewritten
            for line in (x.lstrip() for x in text.splitlines()):      # severity.md's form is indented
                if line.startswith(('{"', '- {"')):
                    form = re.sub(r'("[^"]*")(?: \| "[^"]*")+', r"\1", line.removeprefix("- "))   # "A" | "B": the first
                    try:
                        json.loads(re.sub(r"\[<[^\]]*>\]", "[]", form))                      # [<...>]: an empty list
                    except ValueError:
                        raise AssertionError((step, line))
                    seen[step] = seen.get(step, 0) + 1
        assert seen["reviewer"] == 2, seen          # reviewer.md: the finding form, the answer form
        assert set(seen) >= {"implementer", "reviewer", "fix 1", "fix t1", "recheck 1", "recheck t1", "handoff implementer 1",
                        "handoff reviewer t1", "severity 1", "severity t1"}, seen
        sv = loop["severity"]
        assert os.path.join(R, "sort-1.json") in sv and "End with one message" not in sv, "the sort writes a file and goes on"
        start_keys = ["W=/w", "BR=b", "SCR=/s", "MAIN=/m", "TITLE=Run 9", "BASE=abc", "APP=y"]
        facts = os.path.join(R, "project.md")
        for body, want in (("- Full check time: 12 minutes\n", 13800 + 3 * 720), ("- The full check: make all\n", 13800)):
            with open(facts, "w") as f:
                f.write(body)
            run("start", R, "PROJECT=" + facts, *start_keys)
            assert f"of a {want}s budget" in run("implementer", R, "ELAPSED=0"), ("the facts file's full check time adds to the budget", body)
        run("start", R, "PROJECT=/w/.kiss/project.md", *start_keys)
        assert os.path.exists(os.path.join(HB, "references", "traps.md"))
        skill = open(os.path.join(HB, "SKILL.md")).read()
        for page in ("references/close.md", "references/clock.md"):
            assert f"({page})" in skill and os.path.exists(os.path.join(HB, page)), ("SKILL.md names the page", page)
        assert HB + "/references/traps.md" in rv
    for said in ("`ponytail:ponytail`", "W = /w, branch b", "Never touch the main checkout /m", "never push", "through the seam it names",
                 "see that test fail without your change once", "do not run a test again that passed", "Do not run the full check",
                 f'python3 -I "{HB}/scripts/heavy.py" run --facts "/w/.kiss/project.md" -- <command>',
                 "Commit by explicit path", "`Skipped:` and `Risk:`", 'After a ticket marked "risky"', 'send "continue: <open tickets>"'):
        assert out.count(said) == 1, ("the short prompt and the paragraphs that steer a run", said)
    assert f'python3 -I "{HB}/scripts/heavy.py" run --facts "/w/.kiss/project.md" -- <command>' in rv, "the reviewer's queue command"
    for said in (out, rv, skill):
        assert "product free" not in said, said
    for said in (out, rv):
        assert 'each check that starts or uses that shared resource goes through the queue' in said, "one at a time, no line"
    assert "run at the same time, unless the `Shared test resources:` line of /w/.kiss/project.md says one at a time." in rv
    for step in ("briefs.py", "seed", "utant", "callcheck", "codegraph", "mattpocock", "smoke", "traps.md", "Reviewer checks"):
        assert step not in out.replace(HB, ""), ("a dropped step", step)
    assert loop["fix"].splitlines()[0] == ("Round 1 of Run 9: these items (review findings or an owner decision), to do now. "
                                           "Time: elapsed 5s of a 13800s budget. Past the budget, finish this step and "
                                           "report: the controller holds the budget gate."), "an owner's decision is not read as a review finding"
    assert not any(x in loop["fix"].replace(HB, "") for x in ("callcheck", "codegraph")), "the fix round asks for no dropped step"
    assert "Triage" in rv and "check that each settlement holds" in rv and "do not report a settled line again as new" in rv, "the reviewer checks settled lines, never reports them as new"
    assert "ponytail:ponytail-review" in rv and "G. Risk, load and speed" in rv and "A|B|C|D|E|F|G" in rv
    assert "failed before" in loop["fix"] and '"test":' in loop["fix"], "each fix names its test"
    with tempfile.TemporaryDirectory() as top:                           # two implementers: a review for each, then one of all
        R, w1, w2 = (os.path.join(top, x) for x in ("run", "w", "w-2"))
        os.makedirs(R)
        os.makedirs(w1)

        def git(w, *args):
            return subprocess.run(["git", "-C", w, *args], check=True, capture_output=True, text=True).stdout

        def commit(w, *names):
            for name in names:
                with open(os.path.join(w, name), "a") as f:
                    f.write(w + "\n")
                git(w, "add", name)
            git(w, "commit", "-q", "-m", "x")
            return git(w, "log", "-1", "--format=%h").strip()

        def put(name, body):
            with open(os.path.join(R, name), "w") as f:
                f.write(body if isinstance(body, str) else json.dumps(body))

        git(w1, "init", "-q", "-b", "run")
        git(w1, "config", "user.name", "t")
        git(w1, "config", "user.email", "t@example.com")
        commit(w1, "base")
        base = git(w1, "rev-parse", "HEAD").strip()
        git(w1, "worktree", "add", "-q", "-b", "run-2", w2)
        rows = [{"id": f"T-{n}", "title": "t", "spec": "s", "acceptance": ["a"], "passes": True, "files": [f"T-{n}"]}
                for n in (1, 2, 3)]
        rows[2]["depends_on"] = ["T-1"]
        put("tickets.json", rows)
        put("lanes.json", {"lanes": [["T-1", "T-2"], ["T-3"]], "one": 3, "span": 2})
        first, second = commit(w1, "one.py", "shared.py"), commit(w2, "two.py", "shared.py")
        git(w1, "merge", "-q", "-X", "ours", "--no-edit", "run-2")
        head = git(w1, "rev-parse", "HEAD").strip()
        run("start", R, f"W={w1}", "BR=run", "SCR=/s/", "MAIN=/m", "PROJECT=/p.md", "TITLE=Run 9", f"BASE={base}", "APP=y",
            f"W2={w2}", "BR2=run-2")
        one = run("reviewer", R, "LANE=1", f"HEAD={head}")
        two = run("reviewer", R, "LANE=2", f"HEAD={git(w2, 'rev-parse', 'HEAD').strip()}")
        assert f"implementer 1 of 2. Review only its tickets, T-1, T-2, and only its own commits: {first} (" in one, one
        assert f"implementer 2 of 2. Review only its tickets, T-3, and only its own commits: {second} (" in two, two
        assert second not in one and first not in two and f"in W = {w2}." in two and "on branch run-2 " in two, two
        assert "under /s/review-l1/" in one, one
        final = run("reviewer", R, f"HEAD={head}")
        for said in ("final review of a run with two implementers", f"at the merged head {head}", "Files that both changed: shared.py.",
                     "Tickets that need one of the other implementer: T-3 needs T-1.", "Fix lists of the two reviews: none yet.",
                     "In the product check only these"):
            assert said in final, (said, final)
        put("fix-l1.md", "F1: one")
        put("fix-l2.md", "F1: two")
        final = run("reviewer", R, f"HEAD={head}")
        assert f"Fix lists of the two reviews: {os.path.join(R, 'fix-l1.md')}, {os.path.join(R, 'fix-l2.md')}." in final, final
        assert "acceptance line of" not in final, "no ticket has such a line"
        put("tickets.json", [dict(rows[0], acceptance=["(reviewer) a reads well"]), rows[1],
                             dict(rows[2], acceptance=["b", "(reviewer) the page looks right"])])
        said = run("reviewer", R, f"HEAD={head}")
        assert ("and each fix of the two reviews, and each `(reviewer)` acceptance line of T-1, T-3, again in the merged "
                "product.") in said, said
        assert "(reviewer)` acceptance line of" not in run("reviewer", R, "LANE=1", f"HEAD={head}"), "a lane's review as it is"
        put("tickets.json", [dict(rows[0], risky=True), *rows[1:]])
        assert "check every acceptance line in the product again" in run("reviewer", R, f"HEAD={head}")
        assert "implementer" not in run("reviewer", R, f"HEAD={head}", f"BASE={base}").split("\n")[0], "a risky ticket's own review"
        solo = run("reviewer", R, "LANE=2", f"BASE={base}", f"HEAD={second}")
        assert f"on branch run-2 in W = {w2}." in solo and "two implementers" not in solo, solo.split("\n")[0]
        # the two reviews have their own files, and each fix list goes to the implementer that built it
        for n, w, tickets_ in ((1, w1, "T-1, T-2"), (2, w2, "T-3")):
            put(f"review-l{n}.md", "F1")
            assert os.path.join(R, f"sort-l{n}.json") in run("severity", R, f"ROUND=l{n}")
            fix = run("fix", R, f"ROUND=l{n}")
            assert f"F1: {'one' if n == 1 else 'two'}" in fix, fix
            hand = run("handoff", R, f"ROUND=l{n}", "ELAPSED=0")
            assert f"W = {w}, branch" in hand and f"your tickets are {tickets_} and no others" in hand, hand
        assert "is implementer 1's, not LANE=2" in stops("fix", R, "ROUND=l1", "LANE=2")
        os.remove(os.path.join(R, "lanes.json"))                         # one implementer: today's prompt
        plain = run("reviewer", R, f"HEAD={head}")
        with open(os.path.join(T, "reviewer.md")) as f:
            assert "$CLOCK$SCOPE\n" in f.read()
        assert "two implementers" not in plain and "of 2." not in plain, "with one implementer, the prompt of today"
        assert plain.split("\n")[0].endswith("the controller holds the budget gate."), plain
        assert "plans 1" in stops("reviewer", R, "LANE=1", f"HEAD={head}")

    with tempfile.TemporaryDirectory() as R:                             # two implementers: each has its own folders
        def row(tid, *deps):
            return dict({"id": tid, "title": tid, "spec": "s", "acceptance": ["a"], "passes": False, "files": [tid]},
                        depends_on=list(deps))

        def put(name, data):
            with open(os.path.join(R, name), "w") as f:
                json.dump(data, f)

        put("tickets.json", [row("T-1"), row("T-2", "T-1"), row("T-3"), row("T-4", "T-2"), row("T-5")])
        put("lanes.json", {"lanes": [["T-1", "T-2", "T-4"], ["T-3", "T-5"]], "one": 5, "span": 3})
        run("start", R, "W=/repo/w/run", "BR=run", "SCR=/s/", "MAIN=/m", "PROJECT=/p.md", "TITLE=Run 9", "BASE=abc", "APP=y",
            "W2=/repo/w/run-2", "BR2=run-2")
        one, two = (run("implementer", R, f"LANE={n}", "ELAPSED=0") for n in (1, 2))
        for text, n, w, br, mine, other, folder in ((one, 1, "/repo/w/run,", "run", "T-1, T-2, T-4", "T-3", "/repo/w/run-2"),
                                                    (two, 2, "/repo/w/run-2,", "run-2", "T-3, T-5", "T-1", "/repo/w/run,")):
            assert f"W = {w} branch {br}, already" in text and folder not in text, (n, text)
            assert f"You are implementer {n} of 2: your tickets are {mine} and no others." in text and other not in text, text
            assert f"Scratch files go under /s/implementer{n}/." in text and f"{R}/progress.md with `>>`" in text, text
        assert one.rstrip().splitlines()[-1].startswith("continue: open tickets T-1 (T-1), T-2 (T-2), T-4 (T-4)."), one
        assert two.rstrip().splitlines()[-1].startswith("continue: open tickets T-3 (T-3), T-5 (T-5)."), two
        assert f'python3 -I "{HB}/scripts/tickets.py" pass "{R}" <ID> "/repo/w/run-2"' in two, "the mark is a script's"
        assert "name one with LANE=" in stops("implementer", R) and "plans 2" in stops("implementer", R, "LANE=3")
        with open(os.path.join(R, "fix-1.md"), "w") as f:
            f.write("F1: this")
        fix = run("fix", R, "ROUND=1", "LANE=2")
        assert "F1: this" in fix, fix
        hand = run("handoff", R, "ROUND=1", "LANE=2", "ELAPSED=0")
        assert "your tickets are T-3, T-5" in hand and "W = /repo/w/run-2" in hand, hand
        assert "continue: open tickets T-3 (T-3), T-5 (T-5)." in hand, hand
        assert not any(t in hand for t in ("T-1", "T-2", "T-4")), hand
        put("tickets.json", [row("T-1"), row("T-2", "T-1"), row("T-3", "T-1"), row("T-4", "T-3"), row("T-5")])
        put("lanes.json", {"lanes": [["T-1", "T-2", "T-5"], ["T-3", "T-4"]], "one": 5, "span": 3})
        assert "nothing to build yet" in stops("implementer", R, "LANE=2"), "its first ticket waits for the shared one"
    close = open(os.path.join(HB, "references", "close.md")).read()
    merge, remove = close.index("Move main to that tested commit"), close.index("With two implementers, then remove W2")
    assert merge < remove < close.index("git -C <tmp> branch -d <branch2>"), "the second worktree and branch go after the merge"
    six = {"Full check time:": "- Full check time: 2 minutes",
           "Merge:": "- Merge: ask", "After merge:": "- After merge: ask", "Flake check:": "- Flake check: `make test` x 5",
           "Shared test resources:": "- Shared test resources: none", "Heavy tests:": "- Heavy tests: none"}
    for script in glob.glob(os.path.join(HB, "scripts", "*.py")):                  # --help is no wrong call
        p = subprocess.run([sys.executable, "-I", script, "--help"], capture_output=True, text=True)
        assert (p.returncode, p.stderr) == (0, "") and os.path.basename(script) in p.stdout, (script, p.returncode, p.stderr)
    template = open(os.path.join(T, "project.md")).read()
    assert all(re.search(r"^\W*" + re.escape(line), template, re.M) for line in FACTS), "each line start checks is in the facts template"
    with tempfile.TemporaryDirectory() as cache:                          # a scratch plugin cache: <cache>/<version>/
        def plugin(v):
            os.makedirs(os.path.join(cache, v))
            with open(os.path.join(cache, v, "gemini-extension.json"), "w") as f:
                json.dump({"version": v}, f)
            return os.path.join(cache, v)

        def call(root, *argv):
            o, e = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(o), contextlib.redirect_stderr(e):
                main(["prompt.py", *argv], root=root)
            return o.getvalue(), e.getvalue()
        root, R = plugin("2.1.1"), os.path.join(cache, "run")
        plugin("2.1.0")
        os.makedirs(os.path.join(cache, "notes"))
        os.makedirs(R)
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1"}], f)
        facts = os.path.join(R, "project.md")
        for body, warned in (("# Facts\n- Build steps: none\n", list(six)), ("\n".join(six.values()) + "\n", []), (None, [facts])):
            if body is None:
                os.remove(facts)
            else:
                with open(facts, "w") as f:
                    f.write(body)
            os.remove(os.path.join(R, "run.json")) if os.path.exists(os.path.join(R, "run.json")) else None
            o, e = call(root, "start", R, "PROJECT=" + facts, *start_keys)
            warns = [l for l in o.splitlines() if l.startswith("WARN")]
            assert len(warns) == len(warned) and all(sum(w in l for l in warns) == 1 for w in warned), (body, o)
            assert "Models" not in o, o                                     # an optional line: no WARN
            if warned == list(six):
                assert warns == [
                    "WARN: the facts file has no `Full check time:` line: the budget adds no time for the full check",
                    "WARN: the facts file has no `Merge:` line: the merge gate asks",
                    "WARN: the facts file has no `After merge:` line: a later commit asks",
                    "WARN: the facts file has no `Flake check:` line: the close starts no flake check",
                    "WARN: the facts file has no `Shared test resources:` line: this project's heavy tests may run beside each other",
                    "WARN: the facts file has no `Heavy tests:` line: only the checks of a resource that is \"one at a time\" wait in the queue"], warns
            assert json.load(open(os.path.join(R, "run.json")))["VERSION"] == "2.1.1" and e == "", (body, o, e)
        quiet = call(root, "implementer", R, "ELAPSED=1")
        assert quiet[1] == "" and "Run 9" in quiet[0], "an older version and a folder that is not one: nothing"
        # W with no index of its own, MAIN with one: CodeGraph would answer for W from MAIN, so the run does not start
        trees = [os.path.join(cache, d) for d in ("w", "m")]
        for d in trees:
            os.makedirs(os.path.join(d, ".codegraph"))         # a folder with no index in it is no index
        here = [f"W={trees[0]}", *start_keys[1:3], f"MAIN={trees[1]}", *start_keys[4:]]
        call(root, "start", R, *here)                          # MAIN has none: the project does not use CodeGraph
        open(os.path.join(trees[1], ".codegraph", "codegraph.db"), "w").close()
        try:
            raise AssertionError(call(root, "start", R, *here))
        except SystemExit as x:
            assert f'`codegraph init "{trees[0]}" </dev/null`' in str(x), x
        open(os.path.join(trees[0], ".codegraph", "codegraph.db"), "w").close()
        call(root, "start", R, *here)
        # an empty report file is a report that was not saved, never "no findings"
        for name in ("review-1.md", "review-1b.md"):
            with open(os.path.join(R, "review-1.md"), "w") as f:
                f.write("the report\n")
            open(os.path.join(R, name), "w").close()
            try:
                raise AssertionError(call(root, "severity", R, "ROUND=1"))
            except SystemExit as x:
                assert str(x) == f"severity: empty {os.path.join(R, name)}", x
        plugin("2.2.0")
        newer = "KISS 2.2.0 is installed; this session runs 2.1.1: start the run in a new session\n"
        assert call(root, "start", R, "PROJECT=" + facts, *start_keys)[1] == newer
        assert call(root, "implementer", R, "ELAPSED=1") == (quiet[0], newer), "the line on stderr; the prompt unchanged"
    with tempfile.TemporaryDirectory() as cache:
        os.makedirs(os.path.join(cache, "2.2.0-alpha.1"))
        root, R = plugin("2.2.0"), os.path.join(cache, "run")
        os.makedirs(R)
        assert call(root, "start", R, "PROJECT=" + facts, *start_keys)[1] == "", "a prerelease ranks below its release"
        os.makedirs(os.path.join(cache, "2.10.0"))
        assert call(root, "start", R, "PROJECT=" + facts, *start_keys)[1] == "", "a folder with no manifest holds no version"
        plugin("9.0.0")                                                     # a newer version beside each root below
        for v, manifest, want in (("2.3.0", None, "unknown"), ("2.4.0", ".claude-plugin/plugin.json", "2.4.1")):
            root = os.path.join(cache, v)
            os.makedirs(os.path.join(root, ".claude-plugin"))
            if manifest:
                with open(os.path.join(root, manifest), "w") as f:
                    json.dump({"version": want}, f)
            o, e = call(root, "start", R, "PROJECT=" + facts, *start_keys)
            assert json.load(open(os.path.join(R, "run.json")))["VERSION"] == want, (manifest, o)
            assert (e == "") == (manifest is None), ("no manifest: no newer-version line", manifest, e)
    assert "fails on the old code" in loop["fix"] and "write a `Risk:` line for that item" in loop["fix"], "a fix is proven on the old code"
    assert ("triage fix-now line found after this review" in sv and "a guard or data change is high" in sv
            and sv.index("triage fix-now line") < sv.index("Write /") ), "triage fix-now lines join the sort with a severity"
    assert "take the next open ticket" not in out and "stop where it says" in out, "a continue's batch and its stop win"
    assert "only the findings of severity critical or high" in loop["recheck"], "the recheck covers only critical or high findings"
    assert "reproduced_in_app" in loop["recheck"] and "diff and the test output" in loop["recheck"]
    assert "a broken command or link" in sv and "a low finding with no effect" in sv, "the sort's bar for a fix"
    steps = " ".join(skill.split())
    assert "merge gate" in sv and "2 fix rounds per review and 3 per run" in steps, "the merge gate log and the round caps"
    assert ("only low or medium findings that touch no guard, data or owner rule are left, there is no gate" in steps
            and "offers them as one kiss-mini task" in steps and "Any other finding left asks a gate" in steps), "low leftovers go to one kiss-mini task, the rest to a gate"
    assert sv.count("After a recheck, a low finding that touches no guard, data or owner rule opens no fix round") == 1, "the sort's rule"
    assert "an owner's ask at the merge gate have their own 2" in steps, "D14: the owner's ask"
    assert 'A finding of medium or higher severity that fits none of these is a "fix"' in sv, "every finding has a bucket"
    assert "Start no subagent of your own" in rv, "the reviewer starts no subagent"
    rc = loop["recheck"]
    assert "round 1 of your findings, or work from an owner decision, with the commits a1..b2" in rc, "the recheck's round: findings or decision work (D21)"
    assert re.search(r"For each owner decision in \S+/fix-1\.md: judge its commits in that range by your rubric A to G, and check each of its `\(reviewer\)` lines in the running product\.", rc), rc
    assert sv.count("touches an owner rule only when it breaks that ruling or its acceptance line") == 1, "one definition (D2)"
    assert re.search(r"Never touch the main checkout /m, a live system \(except the exact read-only commands a ruling in \S+/decisions\.md names\), ssh or a git remote\.", rv), "D7"
    assert "with no ruling, report that line in cannot_check and do not run it" in rv and "names its `D<n>`" in rv, "a live read, with a ruling and with none"
    assert rv.count("Read and run the code at def from your own copy under /s, because the implementer may still build in W") == 1, rv
    assert "Where the start command names W, use your copy in its place." in rv, rv
    assert "from a new copy under /s, because a copy at an older head reports a fixed item as not fixed" in loop["recheck"], loop["recheck"]
    assert "its start moved the container" in rv, "a shared app container: the reviewer says so"
    # D2: the copies are detached worktrees that git removes; clones only by the facts line
    with tempfile.TemporaryDirectory() as R:
        for name in ("review-1.md", "fix-1.md", "answer-1.md"):
            with open(os.path.join(R, name), "w") as f:
                f.write("the report\n")
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1", "title": "a ticket", "passes": True}], f)
        facts = os.path.join(R, "project.md")

        def three():                                                         # the prompts, each with the head of its copy
            values = ("HEAD=def", "ROUND=1", "FIX_BASE=a1", "FIX_HEAD=b2")
            return [(run("reviewer", R, "HEAD=def"), "def"), (run("recheck", R, *values), "b2"), (run("handoff", R, "ROLE=reviewer", *values), "b2")]
        run("start", R, "PROJECT=" + facts, *start_keys[:2], "SCR=/s p", *start_keys[3:])
        for body in (None, "- Merge: ask\n", "- Review copy: worktree\n", "- Tests: they clone a repo\n",
                     "- Review copy: `worktree` or `clone (<why>)`\n", template):
            if body is not None:
                with open(facts, "w") as f:
                    f.write(body)
            for text, head in three():
                assert f'`git -C "/w" worktree add -q --detach "/s p/<name>" {head}`' in text, (body, text)
                assert '`git -C "/w" worktree remove --force "/s p/<name>"`' in text and "clone" not in text.replace(HB, ""), (body, text)
                assert text.index('`find "/s p/<name>" -type d ! -perm -200 -exec chmod u+w {} +`') < text.index("worktree remove --force"), (body, text)
                assert "rm -rf" not in text, (body, text)               # an agent that may not delete folders cannot run it
        for body in ("- Review copy: clone (tests commit)\n", "- Merge: ask\nReview copy: `clone (tests commit)`\n", "* **Review copy:** clone\n"):
            with open(facts, "w") as f:
                f.write(body)
            for text, head in three():
                assert f'`git clone -q "/w" "/s p/<name>"; git -C "/s p/<name>" checkout -q --detach {head}`' in text, (body, text)
                assert "worktree add" not in text and "worktree remove" not in text, (body, text)
    assert re.search(r"^- Review copy: .*[Ww]ith no line", template, re.M | re.S), "the facts template says what no line means"
    for name in sorted(os.listdir(T)) + ["../SKILL.md"]:
        assert "archive" not in open(os.path.join(T, name)).read(), name       # no template or step tells a reviewer to use git archive
    # W with an index: the copy command also indexes the copy and lists the callers, over the step's own commits; with none, no word on it
    assert not re.search("codegraph|callcheck", (rv + rc).replace(HB, ""), re.I), "a project with no index"
    with tempfile.TemporaryDirectory() as R:
        W = os.path.join(R, "w")
        os.makedirs(os.path.join(W, ".codegraph"))
        open(os.path.join(W, ".codegraph", "codegraph.db"), "w").close()
        with open(os.path.join(R, "answer-1.md"), "w") as f:
            f.write("the report\n")
        run("start", R, "PROJECT=/w/.kiss/project.md", "W=" + W, *start_keys[1:])
        for text, span in ((run("reviewer", R, "HEAD=def", "ELAPSED=1", "BUDGET=2"), "abc..def"),
                           (run("recheck", R, "ROUND=1", "FIX_BASE=a1", "FIX_HEAD=b2", "ELAPSED=1", "BUDGET=2"), "a1..b2")):
            made = re.search(r'`(git -C "[^"]+" worktree add [^`]*)`', text).group(1)
            assert made.endswith(f' {span.split("..")[1]} && codegraph init "/s/<name>" </dev/null >/dev/null && python3 -I "{HB}/scripts/callcheck.py" -p "/s/<name>" {span}'), made
            assert 'codegraph callers -p "/s/<name>"' in text and f'-p "{W}"' not in text and "codegraph sync" not in text, text
    # D4: the clock from R/run.json (a fixed clock): now minus the start minus the owner waits; a call value wins
    with tempfile.TemporaryDirectory() as R:
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1"}], f)
        clock = [1_000_000.0]

        def at(*argv):
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                main(["prompt.py", *argv], now=lambda: clock[0])
            return buf.getvalue()

        def refused(*argv):
            try:
                at(*argv)
            except SystemExit as x:
                return str(x)
            raise AssertionError(f"must stop: {argv}")
        run_json = os.path.join(R, "run.json")
        for bad in ("abc", "-5", ""):                                        # before start too: the usage, no file
            assert "wait R <seconds>" in refused("wait", R, bad) and not os.path.exists(run_json), bad
        at("wait", R, "60")                                                  # D10: a wait before start, no run.json
        assert json.load(open(run_json)) == {"PRE_WAITS": [60]}, open(run_json).read()
        pre = open(run_json).read()
        assert "wait R <seconds>" in refused("wait", R, "abc") and open(run_json).read() == pre, "a bad wait before start"
        with tempfile.TemporaryDirectory() as R2:                            # a run.json with no START
            with open(os.path.join(R2, "run.json"), "w") as f:
                json.dump({"W": "/w"}, f)
            at("wait", R2, "60")
            assert json.load(open(os.path.join(R2, "run.json"))) == {"W": "/w", "PRE_WAITS": [60]}
        at("start", R, "PROJECT=/w/.kiss/project.md", *start_keys)
        assert json.load(open(run_json))["PRE_WAITS"] == [60] and "START" in json.load(open(run_json)), "start keeps PRE_WAITS"
        at("wait", R, "120")
        at("wait", R, "120")
        assert json.load(open(run_json))["WAITS"] == [120, 120] and json.load(open(run_json))["PRE_WAITS"] == [60]
        clock[0] += 1000
        assert "Time: elapsed 760s of a 7800s budget." in at("implementer", R), "1,000 s on, two waits of 120 s"
        assert "Time: elapsed 5s of a 7800s budget." in at("implementer", R, "ELAPSED=5"), "a call value wins"
        kept = open(os.path.join(R, "run.json")).read()
        for bad in ("abc", "-5", "1.5", ""):
            assert "wait R <seconds>" in refused("wait", R, bad), bad
            assert open(os.path.join(R, "run.json")).read() == kept, bad
        assert "wait R <seconds>" in refused("wait", R), "no seconds"
        at("start", R, "PROJECT=/w/.kiss/project.md", *start_keys)          # a second start keeps the start and the waits
        assert "Time: elapsed 760s of" in at("reviewer", R, "HEAD=h"), "start again: the clock goes on"
        assert json.load(open(run_json))["PRE_WAITS"] == [60], "a second start keeps PRE_WAITS"
        try:                                                                 # a write interrupted before it lands
            save(R, {"START": 1, "WAITS": [object()]})
            raise AssertionError("an unwritable value must fail")
        except TypeError:
            pass
        assert open(os.path.join(R, "run.json")).read() == kept and sorted(os.listdir(R)) == ["run.json", "tickets.json"], os.listdir(R)
        # the fix-round handoff: the implementer's standing rules, then round 2's fix prompt; no per-ticket steps
        with open(os.path.join(R, "tickets.json"), "w") as f:              # every ticket passes: the handoff of before
            json.dump([{"id": "T-1", "passes": True}], f)
        with open(os.path.join(R, "fix-2.md"), "w") as f:
            f.write("FIX-LIST-TWO")
        ho, impl = at("handoff", R, "ROUND=2"), at("implementer", R)
        fix2 = at("fix", R, "ROUND=2")
        assert ho.startswith(f"Read `{R}/progress.md` first"), ho[:200]
        assert ho.rstrip().endswith(fix2.rstrip()) and "FIX-LIST-TWO" in ho, "it ends with the fix step's prompt"
        for rule in ("ponytail:ponytail", "Never touch the main checkout /m", "through the seam it names", "Do not run the full check",
                     "names, also when your agent's own reminder names others"):
            assert ho.count(rule) == 1, ("a standing rule, once", rule)
        for step in ("You build the open tickets", "Commit by explicit path, one commit for the ticket", "When no ticket is open",
                     'After a ticket marked "risky"'):
            assert step not in ho, ("no per-ticket step", step)
            assert step in impl, ("the implementer keeps it", step)
        for text in (fix2, ho):                     # F16: the commit step in the fix prompt, which the handoff ends with
            assert "callcheck" not in text.replace(HB, "") and "explicit path" in text and "as before" not in text, text
        assert "missing ROUND" in refused("handoff", R) and "fix-3.md" in refused("handoff", R, "ROUND=3")
        with open(os.path.join(R, "fix-t1.md"), "w") as f:               # a solo review's round: ROUND=t1
            f.write("FIX-T1")
        ht = at("handoff", R, "ROUND=t1")
        assert "fix round t1" in ht and "FIX-T1" in ht and os.path.join(R, "fix-t2.md") in refused("handoff", R, "ROUND=t2"), ht[:300]
        assert "continue:" not in ho and at("handoff", R, "ROUND=2", "ROLE=implementer") == ho, "ROLE defaults to implementer"
        for bad in ("ROLE=tester", "ROLE=", "ROLE=Reviewer"):
            assert refused("handoff", R, "ROUND=2", bad) == __doc__, bad
        # an implementer's handoff while tickets are open: its whole prompt, the fix round, then the continue text and
        # the line that asks for both reports, the fix round's first
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1", "title": "done one", "passes": True}, {"id": "T-2", "title": "open one", "passes": False}], f)
        hs = at("handoff", R, "ROUND=2")
        assert hs.startswith(f"Read `{R}/progress.md` first") and "FIX-LIST-TWO" in hs and "You build the open tickets" in hs and "1. Build what" in hs, hs[:300]
        assert hs.rstrip().endswith("continue: open tickets T-2 (open one). 1 of 2 pass. Build only these, then stop with your final message.\n"
                                    + BOTH), hs[-600:]
        assert hs.index("FIX-LIST-TWO") < hs.index("continue: open tickets"), "the fix round comes first"
        # a reviewer's handoff: its standing prompt, the progress line, its last findings file, then the round's recheck
        for name, body in (("review-2.md", "REVIEW-TWO"), ("answer-2.md", "ANSWER-TWO")):
            with open(os.path.join(R, name), "w") as f:
                f.write(body)
        rh = at("handoff", R, "ROLE=reviewer", "ROUND=2", "FIX_BASE=a2", "FIX_HEAD=b3")
        parts = [rh.index(x) for x in ("You review Run 9: the commits abc..b3", f"Read `{R}/progress.md` first: it is the record of the work so far.",
                                        f"Your last findings: {R}/review-2.md",
                                        "Do only the recheck below: the prompt above is your standing rules; end with the recheck's json block.",
                                        "The implementer answered round 2 of your findings")]
        assert parts == sorted(parts) and "ANSWER-TWO" in rh and "a2..b3" in rh, rh[:300]
        assert not re.search(r"\$[A-Z_]+", rh), "no $NAME left"
        open(os.path.join(R, "review-2b.md"), "w").close()
        assert f"Your last findings: {R}/review-2.md (the second reviewer's: {R}/review-2b.md)" in at(
            "handoff", R, "ROLE=reviewer", "ROUND=2", "FIX_BASE=a2", "FIX_HEAD=b3"), "a replaced second reviewer finds its list"
        os.remove(os.path.join(R, "review-2b.md"))
        os.rename(os.path.join(R, "answer-2.md"), os.path.join(R, "answer-2.md-kept"))
        assert os.path.join(R, "answer-2.md") in refused("handoff", R, "ROLE=reviewer", "ROUND=2", "FIX_BASE=a2", "FIX_HEAD=b3")
        os.rename(os.path.join(R, "answer-2.md-kept"), os.path.join(R, "answer-2.md"))
        os.remove(os.path.join(R, "review-2.md"))                           # a round of owner decisions only: no review file
        rd = at("handoff", R, "ROLE=reviewer", "ROUND=2", "FIX_BASE=a2", "FIX_HEAD=b3")
        assert rd == rh.replace("/review-2.md", "/fix-2.md") and f"Your last findings: {R}/fix-2.md" in rd, rd[:300]
        os.remove(os.path.join(R, "fix-2.md"))
        why = refused("handoff", R, "ROLE=reviewer", "ROUND=2", "FIX_BASE=a2", "FIX_HEAD=b3")
        assert os.path.join(R, "review-2.md") in why and os.path.join(R, "fix-2.md") in why, why
        with open(os.path.join(R, "fix-2.md"), "w") as f:
            f.write("FIX-LIST-TWO")
        assert "missing ROUND" in refused("handoff", R, "ROLE=reviewer")
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1"}], f)
        # T-7: a fix list that asks for the full check: one WARN on stderr, the whole prompt on stdout
        with open(os.path.join(R, "fix-4.md"), "w") as f:
            f.write("- F1: the guard misses a case; then run the full check")
        o, e = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(o), contextlib.redirect_stderr(e):
            main(["prompt.py", "fix", R, "ROUND=4"], now=lambda: clock[0])
        assert e.getvalue() == ("WARN: the fix list asks for the full check: the controller runs it once at the end; "
                                "name the tests instead\n"), e.getvalue()
        assert "F1: the guard misses a case" in o.getvalue() and o.getvalue().rstrip().endswith('"not_fixed": [{"id": "", "why": ""}]}'), o.getvalue()
        e = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(e):
            main(["prompt.py", "fix", R, "ROUND=2"], now=lambda: clock[0])
        assert e.getvalue() == "", "no full check asked: no WARN"
        # 5.3: the WARN fires on a line that orders the implementer to run the full check, never on one that only names it
        for body, warns in (("- F1: the guard misses a case; then run the full check", True),
                            ("- F2: rerun the full check after the fix", True), ("- F3: through the full check: all selftests pass", True),
                            ("## Full check failures (from the full check at abc1234)\n- F4: test_clock fails: fix the bound", False),
                            ("- F5: test_a failed in the full check; fix its bound", False), ("Run the full check.", True),
                            ("- F2: the test run by the full check fails on a slow disk", False),
                            ("- F4: the selftest that runs through the full check container failed", False),
                            # the old regex's (e34418c) true cases that 3ecbe92 lost: no "the", "a", and "please" before the order
                            ("- F1: rerun full check after the fix", True), ("- F2: fix the bound, then run a full check", True),
                            ("- F3: please run the full check after the fix", True)):
            with open(os.path.join(R, "fix-5.md"), "w") as f:
                f.write(body)
            e = io.StringIO()
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(e):
                main(["prompt.py", "fix", R, "ROUND=5"], now=lambda: clock[0])
            assert bool(e.getvalue()) == warns, (body, e.getvalue())
    # D16, D17: the owner's budget in run.json wins over the computed one; the computed one counts the ticket weights
    with tempfile.TemporaryDirectory() as R:
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1", "weight": 2}, {"id": "T-2"}], f)
        assert budget(R) == 9000, "weight 2 is 20 min, no weight 10 min, plus 2 h: 150 min"
        path = os.path.join(R, "run.json")
        facts = os.path.join(R, "project.md")                                # D18: the full check three times
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": f"T-{i}"} for i in range(14)], f)
        for line, values, want in (("- Full check time: 34 minutes\n", {}, 21720), ("- Merge: ask\n", {}, 15600),
                                   ("- Full check time: 34 minutes\n", {"BUDGET": 9000}, 9000)):
            with open(facts, "w") as f:
                f.write(line)
            with open(path, "w") as f:
                json.dump({"PROJECT": facts, **values}, f)
            assert budget(R) == want, (line, values, budget(R))
        os.remove(path)
        with open(os.path.join(R, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1", "weight": 2}, {"id": "T-2"}], f)
        for bad in (["22800"], ["x"]):                                       # before a start: the usage line
            assert "usage: budget R <seconds>" in stops("budget", R, *bad), bad
        assert not os.path.exists(path)
        assert "BUDGET" in stops("start", R, "PROJECT=/w/.kiss/project.md", *start_keys, "BUDGET=abc"), "start: a whole number"
        run("start", R, "PROJECT=/w/.kiss/project.md", *start_keys, "BUDGET=21000")
        assert json.load(open(path))["BUDGET"] == 21000, "start writes BUDGET into run.json"
        assert run("implementer", R, "ELAPSED=1").count("Time: elapsed 1s of a 21000s budget.") == 1
        assert run("budget", R, "22800") == f"recorded a budget of 22800s in {path}\n"
        assert "Time: elapsed 1s of a 22800s budget." in run("implementer", R, "ELAPSED=1") and budget(R) == 22800
        run("start", R, "PROJECT=/w/.kiss/project.md", *start_keys)          # a second start keeps the owner's budget
        assert budget(R) == 22800
        kept = open(path).read()
        for bad in (["x"], ["1.5"], ["-5"], [""], [], ["1", "2"], ["BUDGET=100"], ["0"], ["00"]):
            assert "usage: budget R <seconds>" in stops("budget", R, *bad), bad
            assert open(path).read() == kept, bad
        for bad in ("0", "00"):                                              # a budget of 0 s: refused, as at the budget step
            assert "BUDGET" in stops("start", R, "PROJECT=/w/.kiss/project.md", *start_keys, "BUDGET=" + bad), bad
            assert open(path).read() == kept, bad
        os.mkdir(path + ".tmp")                                              # the write fails: a folder where the temporary file goes
        why = stops("budget", R, "100")
        os.rmdir(path + ".tmp")
        assert "cannot write" in why and path in why and open(path).read() == kept and json.load(open(path))["BUDGET"] == 22800, why
        os.rename(path, path + "-kept")                                      # a folder in run.json's place
        os.mkdir(path)
        why = stops("budget", R, "100")
        os.rmdir(path)
        assert "is damaged" in why, why
        # run 17 D1: a damaged run.json stops each command that reads it, in one line, and stays byte for byte
        fixes = os.path.join(R, "fix-1.md")
        with open(fixes, "w") as f:
            f.write("FIX-LIST-ONE")
        steps = (["start", R, "PROJECT=" + facts, *start_keys], ["wait", R, "60"], ["budget", R, "100"], ["implementer", R],
                 ["reviewer", R, "HEAD=h"], ["fix", R, "ROUND=1"], ["handoff", R, "ROUND=1"])
        for body in (kept.encode()[:len(kept) // 2], b'["START", 1]', b"", b"\xff\xfe{}", None):   # None: a folder in its place
            for step in steps:
                if body is None:
                    os.mkdir(path)
                else:
                    with open(path, "wb") as f:
                        f.write(body)
                p = subprocess.run([sys.executable, "-I", os.path.abspath(__file__), *step], capture_output=True, text=True)
                assert p.returncode == 1 and p.stdout == "" and len(p.stderr.splitlines()) == 1, (body, step, p)
                assert p.stderr.startswith(path + " is damaged") and "it is unchanged" in p.stderr, (body, step, p.stderr)
                assert f"move it away and run `prompt.py start {R} KEY=VALUE ...` again" in p.stderr, (body, step, p.stderr)
                assert not os.path.exists(path + ".tmp")
                if body is None:
                    os.rmdir(path)                                           # still an empty folder
                else:
                    assert open(path, "rb").read() == body, (body, step)
                    os.remove(path)
        why = stops("budget", R, "100")                                      # no record: the messages of before
        assert why == f"no start time in {path}: run `prompt.py start` first; usage: {BUDGET_FORM}", why
        assert stops("implementer", R) == f"no {path}: run `prompt.py start {R} KEY=VALUE ...` first"
        run("wait", R, "60")
        assert json.load(open(path)) == {"PRE_WAITS": [60]}, "a wait with no record"
        os.remove(path)
        run("start", R, "PROJECT=" + facts, *start_keys)
        assert json.load(open(path))["WAITS"] == [], "a start with no record"
    assert ("You build the open tickets in" in out and "at most 3 open tickets per turn" in out
            and "end your turn with one line that names the tickets you built and the next open one" in out), "D2: batches of 3"
    def versions(root):
        """The versions the four manifests carry: one, or a release would go out with two (run 17 D7)."""
        found = set()
        for m in MANIFESTS:
            with open(os.path.join(root, m)) as f:
                found.add(json.load(f)["version"])
        return found
    assert len(versions(ROOT)) == 1, ("the four manifests carry one version", versions(ROOT))
    with tempfile.TemporaryDirectory() as copy:
        for other in MANIFESTS:                                              # another version in one of them is seen
            for m in MANIFESTS:
                os.makedirs(os.path.dirname(os.path.join(copy, m)), exist_ok=True)
                with open(os.path.join(ROOT, m)) as f, open(os.path.join(copy, m), "w") as g:
                    json.dump(dict(json.load(f), **({"version": "0.0.0"} if m == other else {})), g)
            assert len(versions(copy)) == 2, other
    # run 17 D4: the mod's rule on a question's git (register.tsx) stands in the worker's rules page in the same words
    with open(os.path.join(ROOT, "mods", "kiss-mini", "register.tsx")) as f:
        reads = ", ".join(re.findall(r"'([^']+)'", re.search(r"^const GIT_READS = \[(.*)\]$", f.read(), re.M).group(1)))
    with open(os.path.join(ROOT, "skills", "kiss-mini", "references", "handoff.md")) as f:
        assert f.read().count(f"a question runs only these git commands: {reads}\n") == 1, reads
    print("prompt selftest ok")


if __name__ == "__main__":
    main(sys.argv)
