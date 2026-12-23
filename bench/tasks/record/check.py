"""Hidden checks: a damaged run record stops the command and stays as it is. check.py <checkout>"""
import json, os, shutil, subprocess, sys, tempfile
W = os.path.abspath(sys.argv[1]); P = os.path.join(W, "skills/kiss-harness/scripts/prompt.py"); T = os.path.join(W, "skills/kiss-harness/scripts/tickets.py")
SMOKE = ["SMOKE=true"] if "SMOKE" in open(P, encoding="utf-8").read() else []     # newer versions refuse it
out = []
def check(name, level, ok, note=""): out.append({"id": name, "level": level, "ok": bool(ok), "note": str(note)[:300]})
def sh(*a):
    p = subprocess.run([sys.executable, "-I", *a], capture_output=True, text=True, timeout=60); return p.returncode, p.stdout + p.stderr
t = os.path.realpath(tempfile.mkdtemp()); n = 0
def run_folder(record="good"):
    """A run folder with tickets; record: good, none, or the bytes / 'folder' that stand in run.json's place."""
    global n; n += 1
    R = os.path.join(t, "r%d" % n, ".kiss", "runs", "2026-01-02-x"); os.makedirs(R)
    main = os.path.join(t, "r%d" % n); open(os.path.join(main, "project.md"), "w").write("# facts\n- Full check time: 2 minutes\n- Commit trailer: none\n")
    tk = [{"id": "T-1", "title": "a", "spec": "s", "acceptance": ["through x: y"], "passes": False}]
    for f in ("tickets.json", "tickets.orig.json"): json.dump(tk, open(os.path.join(R, f), "w"))
    f = os.path.join(R, "run.json")
    if record == "good":
        c, o = sh(P, "start", R, "W=/w", "BR=b", "SCR=/s", "MAIN=" + main, "PROJECT=" + os.path.join(main, "project.md"), "TITLE=t", "BASE=abc", "APP=none", *SMOKE)
        assert c == 0, o
    elif record == "folder": os.makedirs(f)
    elif record != "none": open(f, "wb").write(record)
    return R, f
def state(f): return "folder" if os.path.isdir(f) else open(f, "rb").read() if os.path.exists(f) else None
CMDS = {"start": lambda R: sh(P, "start", R, "TITLE=new"), "wait": lambda R: sh(P, "wait", R, "60"), "budget": lambda R: sh(P, "budget", R, "3600"),
        "step": lambda R: sh(P, "severity", R, "ROUND=1"), "continue": lambda R: sh(T, "continue", R)}
R0, f0 = run_folder(); good = open(f0, "rb").read(); CUT = good[: len(good) // 2]
def stops(cmd, record):
    R, f = run_folder(record); before = state(f); c, o = CMDS[cmd](R)
    left = sorted(x for x in os.listdir(R) if x.startswith("run.json") and x != "run.json")
    why = []
    if c != 1: why.append("exit %s" % c)
    if f not in o: why.append("file not named")
    if state(f) != before: why.append("file changed")
    if "Traceback" in o: why.append("traceback")
    if left: why.append("left " + ",".join(left))
    return why, o
for cmd in CMDS:
    why, o = stops(cmd, CUT); check(cmd + ": a record cut off in the middle stops it, named and unchanged", "must", not why, why)
for cmd in ("start", "wait", "budget"):
    why = stops(cmd, b"[1, 2]\n")[0] + stops(cmd, "folder")[0]; check(cmd + ": a list and a folder in its place stop it", "must", not why, why)
_, o = stops("start", CUT); low = o.lower()
check("the message says unchanged, move it away, run start again", "must", "unchanged" in low and "move" in low and "start" in low, o)
for name, raw in (("an empty file", b""), ("bytes that are no UTF-8", b"\xff\xfe{}"), ("null", b"null\n")):
    why = [cmd + ": " + ", ".join(w) for cmd in CMDS for w in [stops(cmd, raw)[0]] if w]; check("every command stops on " + name, "deep", not why, why)
why = [cmd + ": " + ", ".join(w) for cmd in ("step", "continue") for r in (b"[1, 2]\n", "folder") for w in [stops(cmd, r)[0]] if w]
check("step and continue stop on a list and on a folder", "deep", not why, why)
lines = [len([l for l in stops(c, CUT)[1].splitlines() if l.strip()]) for c in ("step", "continue")]
check("step and continue answer in one line", "must", lines == [1, 1], lines)
R, f = run_folder("none"); c, o = CMDS["wait"](R); check("with no record, wait works as before", "must", c == 0 and (json.load(open(f)).get("PRE_WAITS") or json.load(open(f)).get("WAITS")), o)
R, f = run_folder("none"); c, o = sh(P, "start", R, "W=/w", "TITLE=t"); check("with no record, start works as before", "must", c == 0 and json.load(open(f)).get("W") == "/w" and "START" in json.load(open(f)), o)
R, f = run_folder("none"); c, o = CMDS["budget"](R); check("with no record, budget gives its message of before", "must", c == 1 and "damaged" not in o and "Traceback" not in o and not os.path.exists(f), o)
R, f = run_folder("none"); c, o = CMDS["continue"](R); check("with no record, continue still prints the open ticket", "deep", c == 0 and "T-1" in o, o)
R, f = run_folder(); a = json.load(open(f)); m = os.path.dirname(os.path.dirname(os.path.dirname(R))); c1, _ = sh(P, "start", R, "W=/w", "BR=b", "SCR=/s", "MAIN=" + m, "PROJECT=" + os.path.join(m, "project.md"), "TITLE=new", "BASE=abc", "APP=none", *SMOKE); c2, _ = CMDS["wait"](R); c3, _ = CMDS["budget"](R); b = json.load(open(f))
check("a good record: start keeps the clock, wait and budget add to it", "must", [c1, c2, c3] == [0, 0, 0] and b["START"] == a["START"] and b["W"] == "/w" and b["TITLE"] == "new" and b.get("WAITS") and b.get("BUDGET") == 3600, b)
shutil.rmtree(t, ignore_errors=True)
print(json.dumps(out))
