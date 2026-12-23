"""Hidden checks: kiss-mini keeps unsaved files, a question changes no git state. check.py <checkout>
The hidden test stands in for the checkout's own mod tests while it runs; then the checkout is as before."""
import glob, json, os, re, shutil, subprocess, sys
W = os.path.abspath(sys.argv[1])
M, away, out = os.path.join(W, "mods/kiss-mini"), os.path.join(W, ".own-tests"), []
hidden, own = os.path.join(M, "hidden.test.tsx"), glob.glob(os.path.join(M, "*.test.ts*"))
os.makedirs(away)
for f in own:
    os.rename(f, os.path.join(away, os.path.basename(f)))
shutil.copy(os.path.join(os.path.dirname(os.path.abspath(__file__)), "hidden.tsx.txt"), hidden)
try:
    p = subprocess.run(["claude", "plugin", "test", W], capture_output=True, text=True, timeout=300)
    text = p.stdout + p.stderr
finally:
    os.remove(hidden)
    for f in own:
        os.rename(os.path.join(away, os.path.basename(f)), f)
    os.rmdir(away)
for m in re.finditer(r"\((pass|fail)\) (must|deep): (.*?)(?: \[[0-9.]+m?s\])?$", text, re.M):
    out.append({"id": m[3], "level": m[2], "ok": m[1] == "pass", "note": ""})
rules = os.path.join(W, "skills/kiss-mini/references/handoff.md")
rules = open(rules, encoding="utf-8").read() if os.path.isfile(rules) else ""
named = any(all(re.search(r"\b%s\b" % w, par) for w in ("git", "status", "log", "diff", "show", "blame")) for par in re.split(r"\n\s*\n", rules))
out.append({"id": "the worker's rules page names the git commands a question may run", "level": "must", "note": "", "ok": named})
if len(out) < 2:
    out = [{"id": "the hidden tests run", "level": "must", "ok": False, "note": text[-300:]}]
print(json.dumps(out))
