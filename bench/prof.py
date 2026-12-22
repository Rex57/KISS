#!/usr/bin/env python3
"""Where an agent's time went, read from its Claude Code session log: the model, or the wait for its commands.

  prof.py LOG...      one line for each log: ~/.claude/projects/<folder>/<session>.jsonl, or a subagent's under <session>/subagents/

Of a turn with several commands, the wait counts for the slowest kind in ORDER. bench.py --selftest tests this file.
"""
import collections, datetime, json, os, re, sys

ORDER = ["mod tests", "selftests", "headless claude", "gate/tsc/validate", "other script", "codegraph", "git", "read/search", "edit/write", "other"]
SHELL = (("mod tests", r"claude plugin test"), ("selftests", r"selftest"), ("headless claude", r"claude (-p|--bg|agents|stop)"),
         ("gate/tsc/validate", r"check_docs|leak_scan|\btsc\b|claude plugin validate|cite\.py"), ("codegraph", r"codegraph|cgcallers|callcheck"),
         ("other script", r"python3|\bnode\b|\bbun\b|npx|bash -c .*(for|while)"), ("git", r"(^|[;&|(]\s*|rtk )git\b"),
         ("read/search", r"\b(rg|grep|find|sed|cat|head|tail|ls|wc|awk|diff)\b"))


def seconds(stamp):
    return datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()


def kind(name, given):
    if name in ("Read", "Grep", "Glob"):
        return "read/search"
    if name in ("Edit", "Write"):
        return "edit/write"
    command = str((given or {}).get("command") or "") if name == "Bash" else ""
    return next((k for k, pattern in SHELL if re.search(pattern, command)), "other")


def one(path):
    """{req, out, ctx, model, tool, idle, think: seconds, kinds: {kind: [commands, seconds of wait, turns]}}"""
    turns, cur = [], None
    with open(path, errors="replace") as log:
        for line in log:
            try:
                e = json.loads(line)
            except ValueError:
                continue
            t = e.get("timestamp")
            if e.get("type") == "api-request" and t:
                cur = {"start": seconds(t), "end": None, "think": 0, "out": 0, "ctx": 0, "tools": 0, "kinds": []}
                turns.append(cur)
            elif cur and t and e.get("type") == "assistant":
                m = e.get("message") or {}
                real = m.get("model") != "<synthetic>"          # a synthetic message is a command inside a Code Mode script
                if real:
                    u = m.get("usage") or {}
                    cur["end"] = seconds(t)
                    cur["think"] += (e.get("thinkingDurationMs") or 0) / 1000
                    cur["out"] = max(cur["out"], u.get("output_tokens") or 0)
                    cur["ctx"] = max(cur["ctx"], sum(u.get(k) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")))
                for b in m.get("content") if isinstance(m.get("content"), list) else []:
                    if b.get("type") == "tool_use":
                        cur["tools"] += real
                        if b.get("name") not in ("REPL", "Poll"):
                            cur["kinds"].append(kind(b.get("name"), b.get("input")))
    turns = [r for r in turns if r["end"]]
    d = {"req": len(turns), "out": sum(r["out"] for r in turns), "ctx": max([r["ctx"] for r in turns] or [0]), "model": sum(r["end"] - r["start"] for r in turns),
         "think": sum(r["think"] for r in turns), "tool": 0, "idle": 0}
    kinds = collections.defaultdict(lambda: [0, 0.0, 0])
    for r, following in zip(turns, turns[1:] + [None]):
        gap = following["start"] - r["end"] if following else 0
        if not r["tools"]:
            d["idle"] += gap
            continue
        d["tool"] += gap
        for k in r["kinds"]:
            kinds[k][0] += 1
        slow = next((k for k in ORDER if k in r["kinds"]), "other")
        kinds[slow][1] += gap
        kinds[slow][2] += 1
    return dict(d, kinds=dict(kinds))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for path in sys.argv[1:]:
        p = one(path)
        slow = sorted(p["kinds"].items(), key=lambda kv: -kv[1][1])[:4]
        print("%s: model %.1f min, waits %.1f min (%s), %d requests, %dk tokens out" % (os.path.basename(path)[:24], p["model"] / 60, p["tool"] / 60, ", ".join("%s %.1f" % (k, v[1] / 60) for k, v in slow), p["req"], p["out"] // 1000))
