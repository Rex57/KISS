#!/usr/bin/env python3
"""The KISS benchmark: the same real ticket for each model and each form of KISS, graded by checks that the agent never sees.
Standard library only. It starts headless Claude Code sessions, which use your plan or your API credits.

  bench.py check                                 prove the graders: the old code must fail, HEAD must pass (no paid run)
  bench.py run EXP TASKS ARMS SETUPS REP [CAP]   every task x arm x setup in random order, four at a time
  bench.py review EXP SOURCE SETUPS REP [CAP] [ARMS]   the reviewer prompt of each arm on finished work: SOURCE is EXP0/run-id,...
                                                 (a saved result) or reviews/<name> (a change with planted faults)
  bench.py grade EXP [PART]                      grade each run that has no grade (only ids that hold PART)
  bench.py recheck EXP TASK                      after a change to a grader: that task again, from the saved diffs
  bench.py report EXP [ARM]                      the tables; with ARM, each other arm against it, pair by pair
  bench.py publish EXP TITLE [NOTE]              the averages into report/result.md: names and numbers, nothing else
  bench.py clean EXP                             the experiment's work folders and session folders go
  bench.py --selftest

TASKS: record,scan,guard,proof. ARMS: a name of arms.json, or any git ref of this repo (v3.1.1, HEAD): KISS as it was there.
SETUPS: model:effort,... CAP: no new run once the experiment cost this many dollars at API prices.
KISS_LAB: the folder the agents work in, in no git repo (default: kiss-lab in the temp folder).
KISS_BENCH_RESULTS: where the raw results go (default: results/ here, which git ignores: they hold paths and logs).
"""
import collections, datetime, glob, json, math, os, platform, random, re, shutil, statistics, subprocess, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__)); KISS = os.path.dirname(HERE)
RESULTS = os.environ.get("KISS_BENCH_RESULTS") or os.path.join(HERE, "results")
LAB = os.path.realpath(os.environ.get("KISS_LAB") or os.path.join(tempfile.gettempdir(), "kiss-lab"))
PROJECTS = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude"), "projects")
PAGE = os.path.join(HERE, "report", "result.md")
LIMIT, BUDGET, POOL = 45 * 60, 12, 4     # seconds and dollars one run may use; runs at the same time
HB = "skills/kiss-harness"
TEMPLATE = HB + "/templates/implementer.md"


def sh(*a, check=True, **k):
    p = subprocess.run(list(a), capture_output=True, text=True, **k)
    if check and p.returncode:
        raise SystemExit("%s: exit %s\n%s" % (" ".join(a)[:200], p.returncode, (p.stdout + p.stderr)[-1500:]))
    return p.stdout


def read(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        return f.read()


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def rows_of(path):
    return [json.loads(l) for l in read(path).splitlines()] if os.path.exists(path) else []


def add(path, row):
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(row) + "\n")


def tasks():
    return sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(HERE, "tasks", "*", "ticket.json")))


def home(task):
    """A task's folder; a change with planted faults has the same files in reviews/, and its faults.diff."""
    return next((d for d in (os.path.join(HERE, k, task) for k in ("tasks", "reviews")) if os.path.isfile(os.path.join(d, "ticket.json"))), None)


def ticket(task):
    return json.loads(read(os.path.join(home(task), "ticket.json")))


def arm_of(name):
    """An arm of arms.json; any other name is a git ref of this repo: KISS as it was there."""
    known = json.loads(read(os.path.join(HERE, "arms.json")))
    return known[name] if name in known else {"ref": name, "about": "KISS at " + name}


def checkout(ref, to):
    """The files of this repo at ref, with no history: an agent cannot find a later commit there."""
    os.makedirs(to)
    tar = subprocess.run(["git", "-C", KISS, "archive", ref], capture_output=True)
    if tar.returncode:
        raise SystemExit("no such version of this repo: %s" % ref)
    subprocess.run(["tar", "-x", "-C", to], input=tar.stdout, check=True)
    return to


def top_of(W):
    """The folder that prepare made for a run in this lab, from the run's saved path; None for any other path."""
    name = os.path.relpath(W, LAB).split(os.sep)[0]
    return os.path.join(LAB, name) if re.match(r"[a-z]+-[0-9a-f]{4}\Z", name) else None


def known(names, arms, setups):
    """Stops on a wrong name before the first paid run starts."""
    for t in names:
        if not home(t):
            raise SystemExit("no such task: %s (there are %s)" % (t, ", ".join(tasks())))
    for a in arms:
        ref = arm_of(a).get("ref")
        if ref and subprocess.run(["git", "-C", KISS, "rev-parse", "-q", "--verify", ref + "^{commit}"], capture_output=True).returncode:
            raise SystemExit("no such version of this repo: %s" % ref)
    for s in setups:
        if not re.match(r"[^:]+:[^:]+\Z", s):
            raise SystemExit("a setup is model:effort, not %r" % s)


def short(setup):
    return setup.replace("claude-", "").replace(":", "-")


# ---- one run ----

def prepare(task, arm):
    """A repo of its own with one commit of the old code: (the folder the agent works in, its base commit, the prompt)."""
    a, t = arm_of(arm), ticket(task)
    # no path and no prompt says that this is a test
    top = os.path.join(LAB, random.choice("amber basalt cedar delta ember fjord garnet harbor iris juniper".split()) + "-%04x" % random.randrange(65536))
    main = checkout(t["base"], os.path.join(top, "KISS"))
    g = lambda *x: sh("git", "-C", main, *x)
    g("init", "-q", "-b", "main"), g("config", "user.name", "Dev"), g("config", "user.email", "dev@example.com")
    write(os.path.join(main, ".git/info/exclude"), ".kiss/\n.codegraph/\n")
    g("add", "-A"), g("commit", "-q", "-m", "KISS")
    base = g("rev-parse", "HEAD").strip()
    done, decided = ("".join("- %s\n" % x for x in t[k]) for k in ("acceptance", "decisions"))
    if "ref" not in a:
        return main, base, (
            "Please make this change in this repo: %s.\n\n%s\n\nIt is done when all of this holds:\n%s\nWhat I decided:\n%s\n"
            "AGENTS.md says how to run the tests. Work on a branch, commit when it is done, and do not push. Nobody can answer questions "
            "while you work. End with a short report: what you changed, how you tested it, and any risk." % (t["title"], t["spec"], done, decided))
    plug = checkout(a["ref"], os.path.join(top, "kiss-plugin"))
    for name, mine in a.get("files", {}).items():
        shutil.copy(os.path.join(HERE, mine), os.path.join(plug, name))
    name = "2026-01-01-" + task
    W, R, scratch, facts = (os.path.join(main, ".kiss", *x) for x in (("worktrees", name), ("runs", name), ("scratch", name), ("project.md",)))
    row = dict({k: t[k] for k in ("title", "spec", "acceptance", "files", "symbols")}, id="T-1", passes=False)
    for f in ("tickets.json", "tickets.orig.json"):
        write(os.path.join(R, f), json.dumps([row], indent=2))
    write(os.path.join(R, "spec.md"), "# %s\n\nStatus: agreed.\n\n%s\n" % (t["title"], t["spec"]))
    write(os.path.join(R, "decisions.md"), "# Decisions\n\n" + decided)
    write(os.path.join(R, "progress.md"), "Skills: those of your skill list\n")
    shutil.copy(os.path.join(HERE, "tasks", "facts.md"), facts)
    os.makedirs(scratch)
    g("worktree", "add", "-q", "-b", name, W)
    if a.get("codegraph", True) and shutil.which("codegraph"):
        for d in (main, W):
            sh("codegraph", "init", d, stdin=subprocess.DEVNULL)
    script = lambda s, *x: sh(sys.executable, "-I", os.path.join(plug, HB, "scripts", s), *x)
    if "render RUN" in read(os.path.join(plug, HB, "scripts/tickets.py")):          # versions before 4 only
        script("tickets.py", "render", R)
    smoke = ["SMOKE=python3 -I skills/kiss-harness/scripts/prompt.py --selftest"] if "SMOKE" in read(os.path.join(plug, HB, "scripts/prompt.py")) else []   # newer versions refuse it
    script("prompt.py", "start", R, "W=" + W, "BR=" + name, "SCR=" + scratch, "MAIN=" + main, "PROJECT=" + facts, "TITLE=" + t["title"], "BASE=" + base,
           "APP=none: scripts and a mod, their tests are the product", *smoke)
    return W, base, script("prompt.py", "implementer", R)


def launch(name, W, base, prompt, arm, setup, more, d):
    a, (model, effort) = arm_of(arm), setup.split(":")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDECODE", "CLAUDE_CODE_", "CLAUDE_EFFORT")) or re.search("TOKEN|KEY|AUTH", k)}
    env.update(a.get("env", {}))
    own = (["--settings", json.dumps({"env": {"KISS_FEEDBACK": "0", **a.get("env", {})}})] if "ref" in a
           else ["--setting-sources", "project,local", "--strict-mcp-config"])        # bare: no user settings, no plugins
    cmd = ["claude", "-p", prompt, "--model", model, "--effort", effort, "--permission-mode", "auto", "--output-format", "json",
           "--max-budget-usd", str(BUDGET), *own]
    r = dict({"id": name, "arm": arm, "setup": setup, "W": W, "base": base, "at": time.time(), "load": round(os.getloadavg()[0])}, **more)
    with open(os.path.join(d, name + ".out"), "w") as out:
        return r, subprocess.Popen(cmd, cwd=W, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT)


def ready():
    """Before the first paid run: a lab in no repo, and a quiet computer. The version of Claude Code."""
    os.makedirs(LAB, exist_ok=True)
    p = subprocess.run(["git", "-C", LAB, "rev-parse", "--show-toplevel"], capture_output=True, text=True, env=dict(os.environ, LC_ALL="C"))
    if "not a git repository" not in p.stderr:          # a repo, or an answer that git did not give
        raise SystemExit("refused: KISS_LAB (%s) must be in no git repo, because the agents would read its files; git says: %s" % (LAB, (p.stdout + p.stderr).strip()))
    while os.getloadavg()[0] > os.cpu_count():          # minutes on a busy computer say nothing
        print("waiting: the load of this computer is %.0f, more than its %d cores" % (os.getloadavg()[0], os.cpu_count()), flush=True)
        time.sleep(60)
    return sh("claude", "--version").split()[0]


def pool(exp, log, jobs, cap, ready=ready):
    """Each job (id, start) once, at most POOL at a time, in random order; a line in the log for each. 1 when a job did not start."""
    d = os.path.join(RESULTS, exp)
    os.makedirs(d, exist_ok=True)
    path, live, failed = os.path.join(d, log), [], 0
    old = rows_of(path)
    spent, have = sum(x.get("cost") or 0 for x in old if not x.get("copied")), {x["id"] for x in old}
    jobs = [j for j in jobs if j[0] not in have]
    random.shuffle(jobs)
    version = ready() if jobs else None
    while live or jobs:
        while jobs and len(live) < POOL:
            if spent > float(cap):
                print("stopped: $%.2f spent, the cap is $%s; left out: %s" % (spent, cap, ", ".join(j[0] for j in jobs)))
                jobs = []
                break
            name, go = jobs.pop()
            try:
                live.append(go(name, d))
            except (Exception, SystemExit) as e:          # the live runs are paid: wait for them, and keep their rows
                print("stopped: %s did not start: %s\nleft out: %s" % (name, e, ", ".join(j[0] for j in jobs) or "none"), flush=True)
                jobs, failed = [], 1
        time.sleep(2)
        for r, p in list(live):
            late = p.poll() is None
            if late and time.time() - r["at"] < LIMIT:
                continue
            if late:
                p.kill(), p.wait()
            live.remove((r, p))
            text = read(os.path.join(d, r["id"] + ".out"))
            try:
                j = json.loads(text[text.index("{"):])
            except ValueError:
                j = {}
            use = j.get("modelUsage") or {}
            r.update(wall=round(time.time() - r["at"]), late=late, exit=p.returncode, turns=j.get("num_turns"), cost=j.get("total_cost_usd"),
                     session=j.get("session_id"), error=j.get("is_error", True), models=sorted(use), out=sum(v.get("outputTokens", 0) for v in use.values()),
                     claude=version, result=(j.get("result") or text)[-20000:])
            spent += r["cost"] or 0
            add(path, r)
            print("%s: %s s, $%.2f, turns %s%s" % (r["id"], r["wall"], r["cost"] or 0, r["turns"], ", LATE" if late else ""), flush=True)
    return failed


def run(exp, names, arms, setups, rep, cap="60"):
    def start(task, arm, setup):
        def go(name, d):
            W, base, prompt = prepare(task, arm)
            return launch(name, W, base, prompt, arm, setup, {"task": task, "rep": rep}, d)
        return "%s-%s-%s-%s" % (task, arm.replace("/", "_"), short(setup), rep), go
    names, arms, setups = names.split(","), arms.split(","), setups.split(",")
    known(names, arms, setups)
    return pool(exp, "runs.jsonl", [start(t, a, s) for t in names for a in arms for s in setups], cap)


def review(exp, sources, setups, rep, cap="25", arms="kiss"):
    """The reviewer's prompt on finished work: the saved diff, or the one with the planted faults, is its commit."""
    def start(source, arm, setup):
        def go(name, d):
            e, run_id = source.split("/")
            task = run_id.split("-")[0]
            diff = os.path.join(home(task), "faults.diff") if e == "reviews" else os.path.join(RESULTS, e, run_id + ".diff")
            W, base, _ = prepare(task, arm)
            g = lambda *x: sh("git", "-C", W, *x)
            g("apply", "--index", diff), g("commit", "-q", "-m", ticket(task)["title"])
            head, top = g("rev-parse", "HEAD").strip(), top_of(W)
            R = os.path.join(top, "KISS/.kiss/runs", os.path.basename(W))
            tk = json.loads(read(os.path.join(R, "tickets.json")))
            tk[0]["passes"] = True
            write(os.path.join(R, "tickets.json"), json.dumps(tk, indent=2))
            write(os.path.join(R, "progress.md"), read(os.path.join(R, "progress.md")) + "\n## T-1 %s\n\nBuilt: the ticket as its spec says.\nTests: the tests of the "
                  "changed files, all pass.\nMutants: each new guard was broken once in a copy, its test failed.\nSkipped: none\nRisk: none\n" % head[:7])
            prompt = sh(sys.executable, "-I", os.path.join(top, "kiss-plugin", HB, "scripts/prompt.py"), "reviewer", R, "HEAD=" + head)
            return launch(name, W, base, prompt, arm, setup, {"task": task, "source": source, "rep": rep}, d)
        return "review-%s-%s-by-%s-%s" % (source.split("/")[1], arm.replace("/", "_"), short(setup), rep), go
    sources, arms, setups = sources.split(","), arms.split(","), setups.split(",")
    known([x.split("/")[1].split("-")[0] for x in sources], arms, setups)
    return pool(exp, "reviews.jsonl", [start(x, a, s) for x in sources for a in arms for s in setups], cap)


# ---- the grade ----

def graded(task, folder):
    """The hidden checks of a task on a folder: [{id, level: must|deep, ok, note}]."""
    p = subprocess.run([sys.executable, "-I", os.path.join(home(task), "check.py"), folder], capture_output=True, text=True, timeout=900)
    try:
        return json.loads(p.stdout[p.stdout.index("["):])
    except ValueError:
        return [{"id": "the grader ran", "level": "must", "ok": False, "note": (p.stdout + p.stderr)[-400:]}]


def suite(folder, touched):
    """The repo's own tests on a copy: the names that fail. The old proof.py test fails at random, so it counts only when touched."""
    sh("git", "init", "-q", folder), sh("git", "-C", folder, "add", "-A")
    bad = []
    for f in sh("git", "-C", folder, "ls-files", "skills/*.py", "rules/*.py", ".claude/*.py", "tools/*.py").splitlines():
        if (not f.endswith("proof.py") or f in touched) and "--selftest" in read(os.path.join(folder, f)):
            if subprocess.run([sys.executable, "-I", f, "--selftest"], cwd=folder, capture_output=True, timeout=900).returncode:
                bad.append(os.path.basename(f))
    for name, c in (("mod tests", ["claude", "plugin", "test", folder]), ("validate", ["claude", "plugin", "validate", folder]),
                    ("docs gate", [sys.executable, "-I", "tools/check_docs.py", folder])):
        if subprocess.run(c, cwd=folder, capture_output=True, timeout=900).returncode:
            bad.append(name)
    return bad


def added(diff, text_of):
    """The added lines of a diff (-U0): product, test, docs. In a script, all from def selftest on is test."""
    n, f, at, first = {"product": 0, "test": 0, "docs": 0}, "", 0, 0
    for l in diff.split("\n"):
        if l.startswith("+++ "):
            f = l[6:]
            first = next((i for i, x in enumerate(text_of(f).split("\n"), 1) if x.startswith("def selftest")), 10 ** 9)
        elif l.startswith("@@"):
            at = int(re.search(r"\+(\d+)", l).group(1))
        elif l.startswith("+"):
            n["docs" if f.endswith(".md") else "test" if ".test." in f or (f.endswith(".py") and at >= first) else "product"] += 1
            at += 1
    return n


def transcript(session):
    return next(iter(glob.glob(os.path.join(PROJECTS, "*", (session or "-") + ".jsonl"))), None)


def looked(text):
    """What a run read that it must not: this checkout, an installed KISS, the repo on the web."""
    uses = []
    for l in text.splitlines():
        if '"tool_use"' in l:
            c = (json.loads(l).get("message") or {}).get("content")
            uses += [json.dumps(b.get("input")) for b in (c if isinstance(c, list) else []) if isinstance(b, dict) and b.get("type") == "tool_use"]
    return sorted(set(re.findall(re.escape(KISS + "/") + r"|plugins/cache/kiss/|github\.com/\w+/KISS", " ".join(uses))))


def grade(exp, part=""):
    sys.path.insert(0, HERE)
    import prof
    d = os.path.join(RESULTS, exp)
    have = {g["id"] for g in rows_of(os.path.join(d, "grades.jsonl"))}
    for r in rows_of(os.path.join(d, "runs.jsonl")):
        if r["id"] in have or part not in r["id"]:
            continue
        W, copy = r["W"], os.path.join(LAB, "graded", r["id"])
        git = lambda *a: sh("git", "-C", W, *a, check=False)
        shutil.rmtree(copy, ignore_errors=True)
        shutil.copytree(W, copy, symlinks=True, ignore=shutil.ignore_patterns(".git", ".kiss", ".codegraph", "node_modules", "__pycache__"))
        files = git("diff", "--name-only", r["base"]).splitlines()
        text_of = lambda f: read(os.path.join(W, f)) if os.path.isfile(os.path.join(W, f)) else ""
        g = {"id": r["id"], "checks": graded(r["task"], copy), "suite": suite(copy, files), "files": files, "dirty": git("status", "--porcelain").splitlines(),
             "commits": int(git("rev-list", "--count", r["base"] + "..HEAD") or 0), "lines": added(git("diff", "-U0", r["base"], "HEAD"), text_of)}
        write(os.path.join(d, r["id"] + ".diff"), git("diff", r["base"], "HEAD"))
        f = transcript(r["session"])
        if f:
            g["prof"], g["looked"] = prof.one(f), looked(read(f))
            shutil.copy(f, os.path.join(d, r["id"] + ".jsonl"))
        shutil.rmtree(copy, ignore_errors=True)
        add(os.path.join(d, "grades.jsonl"), g)
        print("%s: %d of %d, own tests %s" % (r["id"], sum(c["ok"] for c in g["checks"]), len(g["checks"]), g["suite"] or "green"), flush=True)


def recheck(exp, task):
    d = os.path.join(RESULTS, exp)
    G = rows_of(os.path.join(d, "grades.jsonl"))
    for g in G:
        if g["id"].startswith(task + "-"):
            t = os.path.join(LAB, "again", g["id"])
            shutil.rmtree(t, ignore_errors=True)
            checkout(ticket(task)["base"], t)
            sh("git", "init", "-q", t), sh("git", "-C", t, "apply", os.path.join(d, g["id"] + ".diff"))
            was = {c["id"]: c["ok"] for c in g["checks"]}
            g["checks"] = graded(task, t)
            shutil.rmtree(t, ignore_errors=True)
            print(g["id"], "changed:", [(c["id"][:60], c["ok"]) for c in g["checks"] if was.get(c["id"]) != c["ok"]], flush=True)
    write(os.path.join(d, "grades.jsonl"), "".join(json.dumps(g) + "\n" for g in G))


# ---- the numbers ----

def rows(exp):
    d = os.path.join(RESULTS, exp)
    G = {g["id"]: g for g in rows_of(os.path.join(d, "grades.jsonl"))}
    for r in rows_of(os.path.join(d, "runs.jsonl")):
        if r["id"] in G:
            g = G[r["id"]]
            part = lambda level: [c["ok"] for c in g["checks"] if c["level"] == level]
            share = lambda x: 100.0 * sum(x) / len(x) if x else 100.0
            p = g.get("prof") or {}
            yield dict(r, **g, must=share(part("must")), deep=share(part("deep")), minutes=r["wall"] / 60, model_minutes=p.get("model", 0) / 60, tool_minutes=p.get("tool", 0) / 60,
                       dollars=r["cost"] or 0, product=g["lines"]["product"], test=g["lines"]["test"])


FIELDS = (("must", "ticket checks %"), ("deep", "edge cases %"), ("minutes", "minutes"), ("model_minutes", "model minutes"), ("tool_minutes", "tool minutes"),
          ("dollars", "dollars"), ("product", "product lines"), ("test", "test lines"))


def pairs(R, control):
    """Each other arm against the control on the same task, setup and round: {arm: [(control row, its row)]}."""
    at = {(r["task"], r["setup"], str(r["rep"]), r["arm"]): r for r in R}
    out = collections.defaultdict(list)
    for (t, s, n, a), r in at.items():
        if a != control and (t, s, n, control) in at:
            out[a].append((at[(t, s, n, control)], r))
    return dict(out)


def sign(diffs):
    """The two-sided sign test: how likely so one-sided a result is by chance."""
    up, n = sum(x > 0 for x in diffs), sum(x != 0 for x in diffs)
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(min(up, n - up) + 1)) / 2 ** n) if n else 1.0


def report(exp, control=None):
    R = list(rows(exp))
    mean = lambda v, k: statistics.mean(r[k] for r in v)
    print("%-40s %5s %5s %6s %6s %6s %7s %6s %6s  %s" % ("run", "must", "deep", "min", "model", "tools", "$", "+prod", "+test", "look at"))
    for r in sorted(R, key=lambda r: r["id"]):
        odd = (["own tests: " + ", ".join(r["suite"])] if r["suite"] else []) + (["read: " + ", ".join(r["looked"])] if r.get("looked") else []) + (["late"] if r["late"] else []) + (["busy computer: load %d" % r["load"]] if r.get("load", 0) > 4 * os.cpu_count() else [])
        print("%-40s %4.0f%% %4.0f%% %6.1f %6.1f %6.1f %7.2f %6d %6d  %s" % (r["id"], r["must"], r["deep"], r["minutes"], r["model_minutes"], r["tool_minutes"], r["dollars"], r["product"], r["test"], "; ".join(odd)))
    for key in ("setup", "arm", "task"):
        print("\nby " + key)
        for k in sorted({r[key] for r in R}):
            v = [r for r in R if r[key] == k]
            print("  %-28s n %2d  must %5.1f%%  deep %5.1f%%  minutes %5.1f  $ %5.2f  product lines %4.0f" % (k, len(v), *(mean(v, f) for f in ("must", "deep", "minutes", "dollars", "product"))))
    for arm, P in pairs(R, control).items() if control else ():
        print("\n%s against %s, %d pairs" % (arm, control, len(P)))
        for f, name in FIELDS:
            a, b = [c[f] for c, _ in P], [r[f] for _, r in P]
            d = [y - x for x, y in zip(a, b)]
            print("  %-16s %7.2f -> %7.2f  x%.2f  higher in %d, lower in %d  (chance %.2f)" % (name, statistics.mean(a), statistics.mean(b), sum(b) / sum(a) if sum(a) else 0, sum(x > 0 for x in d), sum(x < 0 for x in d), sign(d)))
    F = collections.Counter((r["task"], c["level"], c["id"]) for r in R for c in r["checks"] if not c["ok"])
    print("\nfailed checks")
    for k, n in F.most_common():
        print("  %2d of %2d  %s, %s: %s" % (n, sum(r["task"] == k[0] for r in R), *k))


NAME, WORDS = re.compile(r"[A-Za-z0-9][\w.: -]{0,79}\Z"), re.compile(r"[^/\\~@<>|]{0,600}\Z")


def part(exp, title, note, R, day):
    """An experiment's part of the public page: names of a fixed form and averages, so no path, log or text of a run can get in."""
    if not WORDS.match(title) or not WORDS.match(note):
        raise SystemExit("refused: the title and the note take plain words, at most 600 characters, with no path, address or mark-up")
    for x in {exp} | {r[k] for r in R for k in ("arm", "setup", "task")} | {str(r.get("claude", "unknown")) for r in R}:
        if not NAME.match(x):
            raise SystemExit("refused: %r is no plain name" % x)
    about = {a: arm_of(a).get("about", a) for a in sorted({r["arm"] for r in R})}
    out = ["## %s: %s (%s)" % (day, title, exp), ""] + ([note, ""] if note else [])
    out += ["%d runs of %d tasks (%s), Claude Code %s, %s with %d cores, %d runs at the same time." % (
        len(R), len({r["task"] for r in R}), ", ".join(sorted({r["task"] for r in R})), " and ".join(sorted({str(r.get("claude", "unknown")) for r in R})), platform.system(), os.cpu_count(), POOL)
        + (" %d of them come from an earlier benchmark: they count for checks, cost and lines, not for minutes." % sum(bool(r.get("copied")) for r in R) if any(r.get("copied") for r in R) else ""), "",
        "| KISS | Model and effort | Runs | Ticket checks | Edge cases | Minutes | Cost | Product lines |", "|---|---|---|---|---|---|---|---|"]
    for a in about:
        for s in sorted({r["setup"] for r in R if r["arm"] == a}):
            v = [r for r in R if r["arm"] == a and r["setup"] == s]
            m = lambda k: statistics.mean(r[k] for r in v)
            timed = [r["minutes"] for r in v if not r.get("copied")]          # a run of another day had another load
            out.append("| %s | %s | %d | %.0f%% | %.0f%% | %s | $%.2f | %.0f |" % (a, s.replace("claude-", "").replace(":", ", "), len(v), m("must"), m("deep"), "%.1f" % statistics.mean(timed) if timed else "not timed", m("dollars"), m("product")))
    return "\n".join(out + [""] + ["- **%s:** %s" % kv for kv in about.items()] + [""])


def private(text):
    """The words of the leak scan's list that the text holds. No list: refused, because a text that nobody checked is not clean."""
    sys.path.insert(0, os.path.join(os.path.dirname(HERE), "tools"))
    import leak_scan
    try:
        return [w.pattern for w in leak_scan.patterns(KISS) if w.search(text)]
    except leak_scan.Refused as e:
        raise SystemExit("refused: %s" % e)


def publish(exp, title, note=""):
    old = re.search(r"^## (\d{4}-\d\d-\d\d): .*\(%s\)$" % re.escape(exp), read(PAGE), re.M)          # a second publish keeps the day of the first
    new = part(exp, title, note, list(rows(exp)), old[1] if old else datetime.date.today().isoformat())
    if private(new):
        raise SystemExit("refused: the text holds a private word")
    head, _, old = read(PAGE).partition("\n## ")
    old = [x for x in ("\n## " + old).split("\n## ")[1:] if x.strip() and "(%s)\n" % exp not in x.split("\n", 1)[0] + "\n"]
    write(PAGE, head.rstrip() + "\n\n" + new.rstrip() + "\n" + "".join("\n## " + x.rstrip() + "\n" for x in old))
    print("wrote %s; read it before you commit it" % os.path.relpath(PAGE, KISS))


def clean(exp):
    """Only what this experiment made: its folders in the lab, and the session folders named after them."""
    R = rows_of(os.path.join(RESULTS, exp, "runs.jsonl")) + rows_of(os.path.join(RESULTS, exp, "reviews.jsonl"))
    tops = {top_of(r["W"]) for r in R} - {None}
    folders = [f for t in tops for f in glob.glob(os.path.join(PROJECTS, glob.escape(re.sub(r"[^A-Za-z0-9]", "-", t)) + "*"))]
    for t in tops:
        subprocess.run(["chmod", "-R", "u+w", t], capture_output=True)
        shutil.rmtree(t, ignore_errors=True)
    if folders and shutil.which("trash"):
        sh("trash", *folders)
        print("%d work folders removed, %d session folders in the Trash" % (len(tops), len(folders)))
    else:
        print("%d work folders removed; %s" % (len(tops), "session folders to remove by hand:" if folders else "no session folders"), *folders, sep="\n")


def prove():
    ok = True
    for task in tasks():
        for ref, want in ((ticket(task)["base"], False), ("HEAD", True)):
            t = os.path.join(LAB, "prove", task + "-" + ref)
            shutil.rmtree(t, ignore_errors=True)
            c = graded(task, checkout(ref, t))
            shutil.rmtree(t, ignore_errors=True)
            good = all(x["ok"] for x in c) if want else not all(x["ok"] for x in c if x["level"] == "must")
            ok = ok and good
            print("%s at %s: %d of %d%s" % (task, ref, sum(x["ok"] for x in c), len(c), "" if good else "  WRONG: this grader proves nothing"))
    for p in sorted(glob.glob(os.path.join(HERE, "reviews", "*", "faults.diff"))):
        task, t = os.path.basename(os.path.dirname(p)), os.path.join(LAB, "prove", "faults")
        shutil.rmtree(t, ignore_errors=True)
        checkout(ticket(task)["base"], t), sh("git", "init", "-q", t), sh("git", "-C", t, "apply", p)
        c = graded(task, t)
        shutil.rmtree(t, ignore_errors=True)
        ok = ok and len(c) > 1 and not any(x["ok"] for x in c)
        print("%s: %d of %d planted faults are there" % (task, sum(not x["ok"] for x in c), len(c)))
    return 0 if ok else 1


def selftest():
    sys.path.insert(0, HERE)
    import prof
    global RESULTS, PAGE, LAB, KISS, private
    # the numbers: pairs, chance, lines
    row = lambda arm, rep, **k: dict({"task": "scan", "setup": "claude-m-1:medium", "rep": rep, "arm": arm, "id": arm, "must": 100.0, "deep": 50.0, "minutes": 2.0, "dollars": 1.0, "product": 10, "claude": "2.1.0"}, **k)
    P = pairs([row("bare", 1), row("bare", "2"), row("kiss", "1"), row("kiss", 3)], "bare")
    assert list(P) == ["kiss"] and len(P["kiss"]) == 1, "a round with no partner is no pair"
    assert sign([1] * 5) == 0.0625 and sign([1, -1]) == 1.0 and sign([]) == 1.0
    diff = "+++ b/a.py\n@@ -0,0 +1,2 @@\n+x\n+y\n@@ -3 +9 @@\n+t\n+++ b/m.test.tsx\n@@ -1 +1 @@\n+t\n+++ b/d.md\n@@ -1 +1 @@\n+d\n"
    assert added(diff, lambda f: "x\ny\n\ndef selftest():\n" if f == "a.py" else "") == {"product": 2, "test": 2, "docs": 1}
    # the public page: names and numbers only
    text = part("x1", "A title", "A note.", [row("bare", 1), row("bare", 2, deep=100.0, dollars=2.0)], "2026-01-02")
    assert "| bare | m-1, medium | 2 | 100% | 75% | 2.0 | $1.50 | 10 |" in text, text
    text = part("x1", "t", "", [row("bare", 1), row("bare", 2, minutes=9.0, copied="x0"), row("kiss", 1, copied="x0")], "2026-01-02")
    assert "| 100% | 50% | 2.0 | $1.00 |" in text and "| 100% | 50% | not timed | $1.00 |" in text and " 2 of them come from" in text, text
    for bad in (dict(title="see /Users/x"), dict(note="C:\\x"), dict(note="~/x"), dict(note="<b>"), dict(note="a@b.example"), dict(R=[row("a/b", 1)]), dict(R=[row("bare", 1, setup="m\n|x")]), dict(R=[row("bare", 1, claude="/bin/x")])):
        try:
            part(**dict(dict(exp="x1", title="t", note="", R=[row("bare", 1)], day="2026-01-02"), **bad))
        except SystemExit as e:
            assert "refused" in str(e), e
        else:
            raise AssertionError("the public page took %r" % bad)
    with tempfile.TemporaryDirectory() as t:
        t = os.path.realpath(t)
        keep = RESULTS, PAGE, LAB, KISS, private
        RESULTS, PAGE = os.path.join(t, "results"), os.path.join(t, "report", "result.md")
        try:
            # the private words: found, and refused with no list
            KISS = os.path.join(t, "KISS")
            sh("git", "init", "-q", KISS)
            try:
                private("a zebra")
            except SystemExit as e:
                assert "no word list" in str(e), e
            else:
                raise AssertionError("with no word list, a text passed as clean")
            write(os.path.join(KISS, ".kiss", "leak-words.txt"), "# a comment\nzebra\n")
            assert private("A Zebra") == ["zebra"] and private("a horse") == []
            # a lab whose path holds /KISS: clean removes the folder of the run, and nothing beside it or above it
            LAB = os.path.join(KISS, ".kiss", "lab")
            for other in ("0", "1"):          # 1: git refuses to read the repo, as it does for a repo of another user
                os.environ["GIT_TEST_ASSUME_DIFFERENT_OWNER"] = other
                try:
                    ready()
                except SystemExit as e:
                    assert "must be in no git repo" in str(e), e
                else:
                    raise AssertionError("a lab inside a repo was taken")
                finally:
                    del os.environ["GIT_TEST_ASSUME_DIFFERENT_OWNER"]
            gone, other = os.path.join(LAB, "amber-12ab"), os.path.join(LAB, "mine", "KISS", "x")
            W = os.path.join(gone, "KISS", ".kiss", "worktrees", "w")
            assert top_of(W) == gone and not any(map(top_of, (other, LAB, KISS, t, "/"))), "clean would take a wrong folder"          # with no delete
            write(os.path.join(W, "a"), ""), write(other, "")
            write(os.path.join(RESULTS, "x3", "runs.jsonl"), "".join(json.dumps({"W": w}) + "\n" for w in (W, other, LAB)))
            clean("x3")
            assert not os.path.exists(gone) and os.path.exists(other) and os.path.exists(os.path.join(KISS, ".git")), "clean removed the wrong folder"
            # a job that does not start: no new job, and the live one still gets its row
            started = []
            def go(name, d):
                started.append(name)
                if len(started) == 2:
                    raise SystemExit("no such version")
                with open(os.path.join(d, name + ".out"), "w") as out:
                    return {"id": name, "at": time.time()}, subprocess.Popen([sys.executable, "-c", "print('{\"total_cost_usd\": 1}')"], stdout=out)
            assert pool("x4", "runs.jsonl", [(n, go) for n in "abc"], 9, ready=lambda: "2.1.0") == 1
            assert len(started) == 2 and [(r["id"], r["cost"]) for r in rows_of(os.path.join(RESULTS, "x4", "runs.jsonl"))] == [(started[0], 1)], started
            LAB, KISS, private = keep[2], keep[3], lambda text: []
            write(PAGE, "# Results\n\nHead.\n\n## 2026-01-01: Old (x0)\n\nold text\n")
            for title, minutes in (("First", 60), ("Second", 120)):          # a second publish of an experiment replaces its part
                write(os.path.join(RESULTS, "x1", "runs.jsonl"), json.dumps({"id": "a", "task": "scan", "arm": "bare", "setup": "claude-m:low", "rep": 1, "wall": minutes, "cost": 1, "late": False, "claude": "2.1.0", "W": "/secret/place", "result": "SECRET"}) + "\n")
                write(os.path.join(RESULTS, "x1", "grades.jsonl"), json.dumps({"id": "a", "checks": [{"id": "c", "level": "must", "ok": True, "note": "SECRET"}], "suite": [], "lines": {"product": 1, "test": 1, "docs": 0}}) + "\n")
                publish("x1", title)
            page = read(PAGE)
            assert page.startswith("# Results\n\nHead.\n\n## ") and page.index("Second (x1)") < page.index("Old (x0)") and "First" not in page and "old text" in page, page
            assert "SECRET" not in page and "/secret" not in page and "| 2.0 |" in page, page
        finally:
            RESULTS, PAGE, LAB, KISS, private = keep
        # where the time went: one request that starts a test, 3 s of model and 5 s of wait, then the last one
        at = lambda s: "2026-01-01T00:00:%02dZ" % s
        use = {"type": "assistant", "timestamp": at(3), "message": {"model": "m", "usage": {"output_tokens": 7}, "content": [{"type": "tool_use", "name": "Bash", "input": {"command": "python3 a.py --selftest"}}]}}
        log = os.path.join(t, "s.jsonl")
        write(log, "\n".join(map(json.dumps, [{"type": "api-request", "timestamp": at(0)}, use, {"type": "api-request", "timestamp": at(8)}, {"type": "assistant", "timestamp": at(9), "message": {"model": "m", "usage": {"output_tokens": 1}, "content": []}}])) + "\n")
        p = prof.one(log)
        assert (p["model"], p["tool"], p["out"], p["kinds"]["selftests"][:2]) == (4, 5, 8, [1, 5]), p
        leak = json.dumps({"message": {"content": [{"type": "tool_use", "input": {"file_path": KISS + "/bench/tasks/scan/check.py"}}]}})
        assert looked(leak) == [KISS + "/"] and looked(json.dumps({"message": {"content": [{"type": "text", "text": KISS + "/"}]}})) == []
    # a wrong name stops before the first run
    for bad in ((["gone"], [], []), ([], ["no-such-ref"], []), ([], [], ["claude-m"])):
        try:
            known(*bad)
        except SystemExit:
            continue
        raise AssertionError("a wrong name passed: %r" % (bad,))
    known(["scan"], ["bare", "HEAD"], ["claude-m:low"])
    # the tasks and the arms are whole
    for task in tasks() + [os.path.basename(os.path.dirname(p)) for p in glob.glob(os.path.join(HERE, "reviews", "*", "faults.diff"))]:
        k = ticket(task)
        assert {"title", "spec", "acceptance", "decisions", "files", "symbols", "base"} <= set(k) and os.path.isfile(os.path.join(home(task), "check.py")), task
    assert home("lookup") and not home("gone")
    for name, a in json.loads(read(os.path.join(HERE, "arms.json"))).items():
        assert a.get("about") and all(os.path.isfile(os.path.join(HERE, f)) for f in a.get("files", {}).values()), name
    assert arm_of("v3.1.1")["ref"] == "v3.1.1" and "ref" not in arm_of("bare")
    print("bench selftest ok")


def main(a):
    calls = {"run": (run, 5, 6), "review": (review, 4, 6), "grade": (grade, 1, 2), "recheck": (recheck, 2, 2), "report": (report, 1, 2), "publish": (publish, 2, 3), "clean": (clean, 1, 1), "check": (prove, 0, 0), "--selftest": (selftest, 0, 0)}
    if not a or a[0] not in calls or not calls[a[0]][1] <= len(a) - 1 <= calls[a[0]][2]:
        sys.exit(__doc__)
    return calls[a[0]][0](*a[1:])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
