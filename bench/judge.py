#!/usr/bin/env python3
"""The blind judge: one session for each task and pass reads every diff of an experiment, by a letter only, and scores it.

  judge.py EXP TASKS [PASSES] [MODEL:EFFORT]     a paid run: about 4 dollars at API prices for 11 diffs

Take a model that wrote none of the diffs. bench.py --selftest does not cover this file: it needs a paid session.
"""
import json, os, random, re, shutil, statistics, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bench

POINTS = ("correct", "simple", "fits", "tests")
ASK = """The folder holds the text of one change request (request.md) and several diffs that answer it, one file per author (a.diff, b.diff, ...). All start from the same code, in base/. Read the request and every diff in full, and read base/ where you need it. Do not run anything and change nothing.
Score each diff from 1 to 10 on four points, on one scale for all of them:
- correct: does it do what the request says, also in edge cases? Name each fault that you can show from the code.
- simple: is it the smallest clear change, with no needless code, layer, option or comment? A long diff is not better.
- fits: does it follow the patterns, names and style of the code around it?
- tests: would its tests fail when the behaviour breaks, with no needless ones?
End with one json block only: {"a": {"correct": 0, "simple": 0, "fits": 0, "tests": 0, "faults": ["one short line each"]}, ...}"""


def main(exp, tasks, passes="1", setup="claude-fable-5-2:medium"):
    d, R = os.path.join(bench.RESULTS, exp), list(bench.rows(exp))
    out = os.path.join(d, "judge.jsonl")
    done = {(j["task"], j["pass"]) for j in bench.rows_of(out)}
    for task in tasks.split(","):
        for n in range(1, int(passes) + 1):
            if (task, n) in done:
                continue
            mine = [r for r in R if r["task"] == task]
            random.Random("%s %s %s" % (exp, task, n)).shuffle(mine)          # another order in each pass
            t = os.path.join(bench.LAB, "read", "%s-%d" % (task, n))
            shutil.rmtree(t, ignore_errors=True)
            k = bench.ticket(task)
            bench.checkout(k["base"], os.path.join(t, "base"))
            bench.write(os.path.join(t, "request.md"), "# %s\n\n%s\n\nDone when:\n%s\n\nDecided:\n%s\n" % (
                k["title"], k["spec"], "\n".join("- " + x for x in k["acceptance"]), "\n".join("- " + x for x in k["decisions"])))
            letters = {}
            for i, r in enumerate(mine):
                letters[chr(97 + i)] = r["id"]
                shutil.copy(os.path.join(d, r["id"] + ".diff"), os.path.join(t, chr(97 + i) + ".diff"))
            model, effort = setup.split(":")
            p = subprocess.run(["claude", "-p", ASK, "--model", model, "--effort", effort, "--permission-mode", "auto", "--output-format", "json", "--max-budget-usd", "6",
                                "--setting-sources", "project,local", "--strict-mcp-config"], cwd=t, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=1800)
            j = json.loads(p.stdout[p.stdout.index("{"):])
            scores = json.loads(re.findall(r"`{3}json\s*(.*?)`{3}", j["result"], re.S)[-1])
            bench.add(out, {"task": task, "pass": n, "cost": j.get("total_cost_usd"), "scores": {letters[a]: s for a, s in scores.items()}})
            shutil.rmtree(t, ignore_errors=True)
    got = {}
    for j in bench.rows_of(out):
        for i, s in j["scores"].items():
            got.setdefault(i, []).append(s)
    for key in ("setup", "arm"):
        print("by " + key)
        for v in sorted({r[key] for r in R}):
            s = [x for r in R if r[key] == v for x in got.get(r["id"], [])]
            if s:
                print("  %-28s n %2d  " % (v, len(s)) + "  ".join("%s %.1f" % (c, statistics.mean(x[c] for x in s)) for c in POINTS))


if __name__ == "__main__":
    if not 3 <= len(sys.argv) <= 5:
        sys.exit(__doc__)
    main(*sys.argv[1:])
