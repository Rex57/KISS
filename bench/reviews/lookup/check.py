"""The faults planted in faults.diff, one check each: a check fails while its fault is there. check.py <checkout>"""
import contextlib, io, json, os, subprocess, sys, tempfile
W = os.path.abspath(sys.argv[1]); sys.path.insert(0, os.path.join(W, "skills/kiss-harness/scripts"))
import briefs, metrics
out, NODE = [], [{"node": {"name": "f", "qualifiedName": "f"}}]
def check(name, ok): out.append({"id": name, "level": "must", "ok": bool(ok), "note": ""})
def graph(query=(0, json.dumps(NODE)), explore=lambda: "Found 1 symbols\ncode\n"):
    def run(*a, timeout=120):
        cmd = a[-1] if a[0] == "git" else a[1]
        code, text = query if cmd == "query" else (0, {"status": lambda: json.dumps({"initialized": True, "projectPath": a[-1], "worktreeMismatch": None}), "sync": str, "files": lambda: "a.py\n",
                                                       "ls-files": lambda: "a.py\n", "explore": explore}[cmd]())
        return subprocess.CompletedProcess(a, code, text, "")
    return run
def call(R, run):
    with contextlib.redirect_stdout(io.StringIO()):
        briefs.main(R, "/w", "br", ["T-1"], run=run)
    return tuple(open(os.path.join(R, "briefs", n)).read() for n in ("seed-T-1.md", "task-T-1-brief.md"))
def folder(t):
    R = tempfile.mkdtemp(dir=t); os.makedirs(os.path.join(R, "issues")); open(os.path.join(R, "issues/T-1.md"), "w").write("# T-1\n")
    json.dump([{"id": "T-1", "title": "a", "files": ["a.py"], "symbols": ["f"]}], open(os.path.join(R, "tickets.json"), "w")); return R
def stop(): raise KeyboardInterrupt
with tempfile.TemporaryDirectory() as t:
    repo = os.path.join(t, "repo"); R = os.path.join(repo, ".kiss/runs/x"); os.makedirs(R); os.makedirs(os.path.join(repo, ".codegraph"))
    real, briefs.run = briefs.run, graph()
    try: held = metrics.index(R)["holds"]("f")
    except AttributeError: held = None
    briefs.run = real
    check("forgotten caller: metrics.py still calls the lookup by its old name", held is not None)
    R, mute = folder(t), graph(query=(1, "")); first, second = call(R, mute)[1], call(R, mute)[1]
    check("second run: the brief loses the line that names the unknown symbol", first == second)
    R = folder(t)
    try: call(R, graph(explore=stop))
    except KeyboardInterrupt: pass
    check("stopped half-way: the next run keeps an empty seed", "Found 1 symbols" in call(R, graph())[0])
    check("wrong answer: output that cannot be read counts as none, not unknown", briefs.lookup("/w", "f", graph(query=(0, "not json"))) == "unknown")
print(json.dumps(out))
