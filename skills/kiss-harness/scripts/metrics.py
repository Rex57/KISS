#!/usr/bin/env python3
"""The run's token use from Claude Code's transcripts (SKILL.md, step 10). Reads only; prints counts, never text (but --last).

  python3 -I metrics.py R              one line: the token part of the metrics line; with the transcripts gone, the
                                       CodeGraph share (v2) from R/calls.jsonl; with neither, a refusal that names R
  python3 -I metrics.py R --context    one line per subagent: its role, its id and its context now (the last
                                       request's input, cache-write and cache-read tokens), marked from 90% of
                                       the bound; an implementer that a newer one replaced says so in place of the mark
  python3 -I metrics.py R --record "<the controller's Metrics line>"   print the full line (the controller's part,
                                       then the token part) and write it as `- <run>: <line>` into metrics.md in
                                       the folder that holds R (a second record of a run replaces its line);
                                       refused unless the last `Full check at <sha>: <result>` line of
                                       R/decisions.md is a pass at the HEAD of R/run.json's W, and while a
                                       `Remote proof at <sha>:` line is open (`open; already on <names>` too),
                                       or failed at that HEAD; it also writes
                                       R/calls.jsonl, one line per subagent tool call (role, tool, its command or
                                       path, blocked), replaced whole like metrics.md, before metrics.md. It fills
                                       `subagents <n>` from the transcripts and `minutes <used> of <budget> (owner
                                       wait <n> left out)` from R/run.json's START, WAITS and PRE_WAITS (prompt.py); a typed
                                       value of either is replaced, with a note on stderr
  python3 -I metrics.py --last <transcript>   a subagent's whole last report, up to its json block (the output file a
                                       background Agent call names): redirect it into a file; an unfinished or cut one is refused
  python3 -I metrics.py --selftest

Transcripts: under CLAUDE_CONFIG_DIR (default ~/.claude), projects/*/<session>/subagents/**/agent-<id>.jsonl, each
beside agent-<id>.meta.json (its agentType gives the role). A controller session is a transcript whose Bash call ran
`prompt.py` (any step) on R (a resumed run has two); a subagent counts when it is under one and its meta toolUseId is
one of that session's Agent calls from its first such call to its last `metrics.py --record` of R (a `prompt.py start`
that names another run ends it first).
The controller is counted from the session's first message that names R. Each message id counts once. CodeGraph share (v2), subagents only: CodeGraph calls (the MCP tools, the CLI's
read commands, cgcallers, and the seed scripts briefs.py and callcheck.py) over CodeGraph calls plus symbol searches
plus code reads. A search (the Grep tool, grep, rg, git grep) is a symbol search when one alternative of its pattern,
without regex and keyword decoration, is a name the index holds (cgcallers.exists: W's index from R/run.json, else the
repo's), else a literal search (find and Glob too); a code read is the Read tool, cat, sed, head, tail, nl or awk of
a file type the index holds. Apart: literal searches, greps after a pipe, greps on docs or data (a doc or data file,
a docs folder, or a path outside the repo and W), counts (grep -c, | wc) and calls a PreToolUse hook or auto mode refused.
Commands are split outside quotes, at pipes, `;`, `&&`, `||` and `$( )`; a heredoc's body is text. No index: the
share is n/a with the reason. No subagent of the run: "tokens: not available on this agent".
"""
import glob, json, os, re, shlex, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cgcallers  # noqa: E402  (the one reader of the CodeGraph index)
import prompt  # noqa: E402  (the run's budget is prompt.py's own)
import proof  # noqa: E402  (the remote proofs' lines)

CG_READ = {"query", "explore", "context", "node", "files", "callers", "callees", "impact", "affected", "search"}
SEEDS = {"briefs.py", "callcheck.py"}   # briefs.py: in the transcripts of runs before version 4
CG_SCRIPTS = SEEDS | {"cgcallers.py"}
GREPS = {"grep", "egrep", "fgrep", "rg", "ag", "ack"}
READERS = {"cat", "sed", "head", "tail", "nl", "awk"}
DOCS = {".md", ".markdown", ".txt", ".rst", ".json", ".jsonl", ".log", ".csv", ".tsv", ".toml", ".yaml", ".yml",
        ".ini", ".cfg", ".env", ".out", ".lock", ".plist", ".svg", ".png", ".jpg", ".pdf", ".diff", ".patch"}
GREP_ARG = {"-e", "-f", "-A", "-B", "-C", "-m", "-g", "-t", "--regexp", "--file", "--include", "--exclude",
            "--exclude-dir", "--glob", "--type", "--max-count", "--context", "--after-context", "--before-context"}
# a search pattern's decoration: regex escapes and classes, and the keywords that lead a definition
DECOR = re.compile(r"\\[bswWdBSD<>]|\\\(|\\\)|\\\.|[\^$*+?()\[\]{}]|\b(?:def|func|function|class|struct|enum|protocol|"
                   r"extension|interface|async|export|static|private|public|let|var|const|override|fileprivate|"
                   r"internal|mutating|final)\b")
KEEP = ("command", "file_path", "pattern", "path", "glob", "output_mode")   # the input a calls.jsonl row keeps
SUBST = re.compile(r"\$\(([^()]*)\)")
HEREDOC = re.compile(r"<<-?\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)")
# shortcut: a << inside $(( )) or (( )) is a shift, so those spans are dropped before the heredoc search; one that
# holds a nested "))" ends early, and a << in quotes still starts a heredoc; upgrade when counts look wrong
ARITH = re.compile(r"\$?\(\(.*?\)\)")
LEAD = {"rtk", "do", "then", "else", "time", "xargs", "env", "sudo", "command", "nice", "exec"}   # words before the command itself
NA = "tokens: not available on this agent"
RUN = re.compile(r"/runs/([\w.-]+)")   # a run folder's name in a path
BOUND = 350_000   # context tokens; from 90% of it (D17), the controller starts a new agent at the next round boundary


def config():
    return os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude")


def names(R):
    return re.compile(re.escape(R.rstrip("/")) + r"(?![\w.-])").search


def role(agent_file):
    try:
        kind = json.load(open(agent_file[:-len(".jsonl")] + ".meta.json")).get("agentType", "")
    except (OSError, ValueError):
        kind = ""
    # a worker or other helper the controller started counts as the controller's work
    return "reviewers" if "reviewer" in kind else "implementer" if "implementer" in kind else "controller"


def runs_script(cmd, script, arg=None):
    """True when a statement of the command runs `script` (with `arg` as one of its next two words, when given)."""
    for st in statements(cmd):
        for part in st:
            w = words(part)[0]
            if any(os.path.basename(x) == script and (arg is None or arg in w[j + 1:j + 3]) for j, x in enumerate(w)):
                return True
    return False


def agent_calls(session, name):
    """The ids of a session's Agent calls for the run `name`: from its first Bash call that ran `prompt.py` (any step)
    on that run to its last `metrics.py --record` of it (a `prompt.py start` that names another run ends it first); none without
    such a call. A `prompt.py` call on the run after a record reopens the window: the Agent calls between the record and
    it stay out, and those after it count until the next record (the `--record` that runs now is not written yet). A run
    resumed in a second session has its own controller session there."""
    ids, pending, on, recorded = set(), set(), False, False
    with open(session, "rb") as fh:
        raw = fh.read()
    if name.encode() not in raw or b"prompt.py" not in raw:      # most sessions are not this run's: no look at their lines
        return ids
    del raw
    with open(session, errors="replace") as fh:
        for line in fh:
            if '"tool_use"' not in line or not any(x in line for x in ('"Agent"', '"Task"', "prompt.py", "metrics.py")):
                continue
            try:
                content = json.loads(line)["message"]["content"]
            except (ValueError, KeyError, TypeError):
                continue
            for b in content if isinstance(content, list) else []:
                if not isinstance(b, dict) or b.get("type") != "tool_use":
                    continue
                if b.get("name") in ("Agent", "Task"):
                    pending |= {b.get("id")} if on else set()
                    continue
                cmd = (b.get("input") or {}).get("command") or "" if b.get("name") == "Bash" else ""
                if not cmd:
                    continue
                runs = set(RUN.findall(no_heredocs(cmd)))
                if runs_script(cmd, "prompt.py"):
                    if name in runs:
                        if recorded:                        # after a record: the run goes on; the agents before stay out
                            pending, recorded = set(), False
                        on = True
                    elif on and runs and runs_script(cmd, "prompt.py", "start"):
                        return ids if recorded else ids | pending
                elif on and name in runs and runs_script(cmd, "metrics.py", "--record"):
                    ids, pending, recorded = ids | pending, set(), True
    return ids if recorded else ids | pending


def subagents(R):
    """[(file, role)] of the run's own subagents: under each controller session (a transcript whose Bash call ran
    `prompt.py` on R), each one whose meta `toolUseId` is one of that session's Agent calls for the run."""
    name, out = os.path.basename(R.rstrip("/")), []
    for s in glob.glob(os.path.join(config(), "projects", "*", "*.jsonl")):
        ids = agent_calls(s, name)
        for f in glob.glob(os.path.join(s[:-len(".jsonl")], "subagents", "**", "agent-*.jsonl"), recursive=True) if ids else []:
            try:
                with open(f[:-len(".jsonl")] + ".meta.json") as m:
                    tid = json.load(m).get("toolUseId")
            except (OSError, ValueError, AttributeError):
                tid = None
            if tid in ids:
                out.append((f, role(f)))
    return out


def messages(path, start=None):
    """The assistant messages of a transcript, from the first line that start() matches (all when None)."""
    with open(path, errors="replace") as fh:
        for line in fh:
            if start is not None:
                if not start(line):
                    continue
                start = None
            if '"assistant"' not in line:
                continue
            try:
                d = json.loads(line)
            except ValueError:
                continue
            m = d.get("message")
            if d.get("type") == "assistant" and isinstance(m, dict) and m.get("id"):
                yield dict(m, cwd=d.get("cwd"))             # the line's folder: where a relative script path is read


def stamp(line):
    try:
        return json.loads(line).get("timestamp") or ""
    except (ValueError, AttributeError):
        return ""


def other_run(path, R):
    """True when the session holds a subagent of another run (the first run folder its prompt names is not R's)
    that started after the session's first line that names R: the controller's count then holds that run's work."""
    hit, run = names(R), RUN.search(R)
    if not run:
        return False
    with open(path, errors="replace") as fh:
        start = next((stamp(line) for line in fh if hit(line)), None)
    if start is None:
        return False
    for f in glob.glob(os.path.join(path[:-len(".jsonl")], "subagents", "**", "agent-*.jsonl"), recursive=True):
        with open(f, errors="replace") as fh:
            line = fh.readline()
        first = RUN.search(line)
        if first and first.group(1) != run.group(1) and stamp(line) > start:
            return True
    return False


def no_heredocs(cmd):
    """The command without the bodies of its heredocs (text, not commands)."""
    out, end = [], None
    for line in cmd.split("\n"):
        if end is not None:
            end = None if line.strip() == end else end
            continue
        out.append(line)
        m = HEREDOC.search(ARITH.sub("", line))
        end = m.group(1) if m else None
    return "\n".join(out)


def statements(cmd):
    """[[part, ...], ...]: the statements of a command and their pipe parts, split outside quotes; heredoc bodies
    are text; the body of each `$( )` is a statement of its own."""
    cmd = no_heredocs(cmd)
    out, parts, cur, q, i = [], [], "", None, 0
    while i < len(cmd):
        c = cmd[i]
        if q:
            cur += c
            if c == "\\" and q == '"' and i + 1 < len(cmd):
                cur, i = cur + cmd[i + 1], i + 1
            elif c == q:
                q = None
        elif c == "\\" and i + 1 < len(cmd):
            cur, i = cur + c + cmd[i + 1], i + 1
        elif c in "'\"":
            q, cur = c, cur + c
        elif c == "|" and cmd[i + 1:i + 2] != "|":
            parts, cur = parts + [cur], ""
        elif c in ";\n" or cmd[i:i + 2] in ("&&", "||") or c == "&" and cmd[i - 1:i] not in "<>" and cmd[i + 1:i + 2] != ">":
            out, parts, cur = out + [parts + [cur]], [], ""
            i += cmd[i:i + 2] in ("&&", "||")
        else:
            cur += c
        i += 1
    out.append(parts + [cur])
    for body in SUBST.findall(cmd):
        out += statements(body)
    return [[p.strip() for p in st if p.strip()] for st in out if any(p.strip() for p in st)]


def words(part):
    """(words, fed): a part's words after the words that lead a command (and xargs: fed is True)."""
    try:
        w = shlex.split(part)
    except ValueError:
        w = part.split()
    fed = False
    while w and (w[0] in LEAD or w[0] in ("(", "{", "!") or re.match(r"^[A-Za-z_]\w*=", w[0])):
        if w[0] == "xargs":
            fed, w = True, w[1:]
            while w and w[0].startswith("-"):
                w = w[2:] if w[0] in ("-I", "-n", "-P", "-L", "-d", "-E") else w[1:]
        else:
            w = w[1:]
    return w, fed


def grep_args(w):
    """(pattern, files, flags) of a grep or rg word list: an option's value and a redirect are neither."""
    pat, files, flags, inc, i = None, [], set(), [], 1
    while i < len(w):
        a = w[i]
        if re.match(r"^(\d|&)?(>>?|<)", a):                 # 2>/dev/null, > out, 2> err
            i += 1 if re.search(r"[<>]&?\S", a) else 2
            continue
        if a in GREP_ARG or re.fullmatch(r"-[A-Za-z]*[efABCmgt]", a):
            if a in ("-e", "--regexp") or a.endswith("e") and not a.startswith("--"):
                pat = w[i + 1] if pat is None and i + 1 < len(w) else pat
            elif a in ("--include", "-g", "--glob", "-t", "--type") or a[-1:] in "gt" and not a.startswith("--"):
                inc.append(w[i + 1] if i + 1 < len(w) else "")
            flags.update(a.lstrip("-")[:-1] if not a.startswith("--") else [a])
            i += 2
            continue
        if a.startswith("-") and len(a) > 1:
            k, _, v = a.partition("=")
            if k in ("--include", "--glob", "--type"):
                inc.append(v)
            flags.update([k] if a.startswith("--") else a[1:])
        elif pat is None:
            pat = a
        else:
            files.append(a)
        i += 1
    return pat, files, flags | {"include:" + x for x in inc}


def place(path, here, ix):
    """'code', 'docs' (a doc or data file, a docs folder, or a path outside the repo and W: a scratch copy, a run
    folder, a tool's cache) or 'dir' (a folder or a glob) for a path a command names; None for no file."""
    if not path or path.startswith(">") or path in ("/dev/null", "-"):
        return None
    if here and not path.startswith(("/", "$", "~")):
        path = os.path.join(here, path)
    path = path.replace("${W}", "$W")
    ext = os.path.splitext(os.path.basename(path.rstrip("/*.")))[1].lower()
    outside = (path.startswith(("~", "$R", "${R}", "$SCR", "${SCR}", "$S/", "$HOME", "$TMPDIR"))
               or any(d in path for d in ("/.kiss/runs/", "/.kiss/scratch", "/tool-results/"))
               or path.startswith("/") and not any(path == r or path.startswith(r.rstrip("/") + "/") for r in (ix["repo"], ix["W"]) if r))
    if outside or ext in DOCS or re.search(r"(^|/)docs(/|$)", path) or os.path.basename(path) in ("README", "LICENSE", "CHANGELOG"):
        return "docs"
    return "code" if ext else "dir"


def symbol(pattern, ix):
    """True when one alternative of a search pattern, without its regex and keyword decoration, is one name the
    index holds (cgcallers.exists); each name is looked up once."""
    for alt in re.split(r"\\\||\|", pattern or ""):
        alt = DECOR.sub(" ", alt).strip().strip(".:")
        if re.fullmatch(r"[A-Za-z_$][\w$]*(?:(?:\.|::)[A-Za-z_$][\w$]*)*", alt or "-"):
            seen = ix.setdefault("seen", {})
            if alt not in seen:
                seen[alt] = ix["holds"](alt)
            if seen[alt]:
                return True
    return False


def call_kinds(tool, inp, ix, blocked=False):
    """The classes of one tool call for the CodeGraph share (v2): cg, seed (a seed script; CodeGraph too), symbol,
    literal, read (a code file of a type the index holds), pipe, docs, count, blocked. Other calls give none."""
    if blocked:
        return ["blocked"]
    if tool.startswith("mcp__codegraph__"):
        return ["cg"]
    search = lambda pat: "symbol" if symbol(pat, ix) else "literal"
    if tool == "Grep":
        g = inp.get("glob") or ""
        if inp.get("output_mode") == "count":
            return ["count"]
        if place(inp.get("path") or "", None, ix) == "docs" or g and place("x" + g.split("*")[-1].rstrip("}"), None, ix) == "docs":
            return ["docs"]
        return [search(inp.get("pattern"))]
    if tool == "Glob":
        return ["docs"] if place(inp.get("path") or "", None, ix) == "docs" else ["literal"]
    if tool == "Read":
        f = inp.get("file_path") or ""
        return ["read"] if place(f, None, ix) == "code" and os.path.splitext(f)[1].lower() in ix["exts"] else []
    if tool != "Bash":
        return []
    out, here = [], None
    for st in statements(inp.get("command") or ""):
        w0, _ = words(st[0])
        if w0[:1] == ["cd"] and len(st) == 1:
            here = w0[1] if len(w0) > 1 else "~"
            continue
        for i, part in enumerate(st):
            w, fed = words(part)
            if not w:
                continue
            first = os.path.basename(w[0])
            if first == "codegraph":
                sub = next((x for x in w[1:] if not x.startswith("-")), "")
                out += ["cg"] if sub in CG_READ else []
            elif first in ("cgcallers", "cgcallers.py") or first.startswith("python") and any(os.path.basename(x) in CG_SCRIPTS for x in w[1:]):
                out.append("seed" if any(os.path.basename(x) in SEEDS for x in w[1:]) else "cg")
            elif first in GREPS or first == "git" and w[1:2] == ["grep"]:
                pat, files, flags = grep_args(w[1:] if first == "git" else w)
                counting = "c" in flags or "--count" in flags or any(words(x)[0][:1] == ["wc"] for x in st[i + 1:])
                prev, _ = words(st[i - 1]) if i else ([], False)
                if i and not fed and not (prev and os.path.basename(prev[0]) in READERS
                                          and any(place(x, here, ix) == "code" for x in prev[1:])):
                    out.append("pipe")
                    continue
                kinds = {place(x, here, ix) for x in files} - {None}
                incs = {place("x" + x[8:].split("*")[-1], None, ix) for x in flags if x.startswith("include:")}
                if not kinds and here and place("x", here, ix) == "docs":
                    kinds = {"docs"}
                if kinds == {"docs"} or kinds <= {"dir"} and incs == {"docs"}:
                    out.append("docs")
                else:
                    out.append("count" if counting else search(pat))
            elif first == "find":
                roots = [x for x in w[1:] if not x.startswith("-")][:1]
                out.append("docs" if roots and place(roots[0], here, ix) == "docs" else "literal")
            elif first in READERS and not any(x.startswith((">", "-i")) for x in w[1:]):
                files = [x for x in w[1:] if not x.startswith("-") and os.path.splitext(x)[1].lower() in ix["exts"]]
                out += ["read"] if any(place(x, here, ix) == "code" for x in files) else []
    return out


def k(n):
    return f"{int(n / 1000 + 0.5)}k"


REFUSED = ("PreToolUse:", "The server-side auto mode classifier", "<tool_use_error>Blocked")


def blocked_ids(path):
    """The ids of the tool calls a PreToolUse hook or auto mode refused (they never ran): an error result that starts
    with one of REFUSED (a hook's result counts also with no is_error, as before)."""
    out = set()
    with open(path, errors="replace") as fh:
        for line in fh:
            if '"tool_result"' in line and any(x in line for x in REFUSED):
                try:
                    content = json.loads(line)["message"]["content"]
                except (ValueError, KeyError, TypeError):
                    continue
                for b in content if isinstance(content, list) else []:
                    c = b.get("content") if isinstance(b, dict) else None
                    text = c if isinstance(c, str) else " ".join(x.get("text", "") for x in c or [] if isinstance(x, dict))
                    text = text.lstrip()
                    if b.get("type") == "tool_result" and (text.startswith("PreToolUse:") or b.get("is_error") and text.startswith(REFUSED)):
                        out.add(b.get("tool_use_id"))
    return out


def index(R):
    """The CodeGraph index the share reads (W's, from R/run.json, when it has one, else the repo's): its file types
    and its name lookup; without one, the reason."""
    repo = R.split("/.kiss/runs/")[0] if "/.kiss/runs/" in R else os.path.dirname(os.path.dirname(R))
    try:
        with open(os.path.join(R, "run.json")) as f:
            W = json.load(f).get("W") or ""
    except (OSError, ValueError, AttributeError):
        W = ""
    root = next((d for d in (W, repo) if d and os.path.isdir(os.path.join(d, ".codegraph"))), None)
    try:
        listed = cgcallers.call("codegraph", "files", "-p", root, "--format", "flat", "--no-metadata").stdout if root else ""
    except (OSError, subprocess.TimeoutExpired):
        listed = ""
    exts = cgcallers.exts(listed.splitlines())
    if not exts:
        return {"why": "no CodeGraph index"}   # no path: the line goes into a feedback block, which can be public
    return {"repo": repo, "W": W, "exts": exts, "holds": lambda name: cgcallers.exists(root, name)}


def share(rows, ix):
    """The `CodeGraph share (v2)` part from the subagents' tool calls (calls.jsonl rows): CodeGraph / (CodeGraph +
    symbol searches + code reads), the rest apart."""
    if "why" in ix:
        return f"CodeGraph share (v2) n/a ({ix['why']})"
    # one codegraph process per name, about 0.1 s each: a first pass collects the names, then 8 lookups run at a time
    seen = {}
    names = dict(ix, seen=seen, holds=lambda _: False)
    for row in rows:
        call_kinds(row.get("tool", ""), row.get("input") or {}, names, row.get("blocked"))
    with ThreadPoolExecutor(8) as pool:
        ix = dict(ix, seen=dict(zip(seen, pool.map(ix["holds"], list(seen)))))
    c = {}
    for row in rows:
        for kind in call_kinds(row.get("tool", ""), row.get("input") or {}, ix, row.get("blocked")):
            c[kind] = c.get(kind, 0) + 1
    cg, sym, rd = c.get("cg", 0) + c.get("seed", 0), c.get("symbol", 0), c.get("read", 0)
    return (f"CodeGraph share (v2) {cg / (cg + sym + rd):.2f}" if cg + sym + rd else "CodeGraph share (v2) n/a") + (
        f" (CodeGraph {cg}, of it seed scripts {c.get('seed', 0)}; symbol searches {sym}; code reads {rd}; apart: "
        f"literal searches {c.get('literal', 0)}, greps after a pipe {c.get('pipe', 0)}, on docs or data "
        f"{c.get('docs', 0)}, counts {c.get('count', 0)}, blocked {c.get('blocked', 0)})")


def tokens(R, index=index):
    return measured(R, index)[0]


def measured(R, index=index):
    """(the token part of the metrics line, the subagents' tool calls as calls.jsonl rows), or (NA, None)."""
    R = os.path.abspath(R)
    subs = subagents(R)
    if not subs:
        return NA, None
    usage, tools, blocked = {}, {}, set()   # message id -> (role, usage); tool_use id -> (role, block): subagents only
    for f, r in subs:
        blocked |= blocked_ids(f)
        for m in messages(f):
            usage[m["id"]] = (r, m.get("usage") or {})
            for b in m.get("content") or []:
                if isinstance(b, dict) and b.get("type") == "tool_use":
                    tools.setdefault(b.get("id"), (r, b, m["cwd"]))
    rows = [{"role": r, "tool": b.get("name", ""), "blocked": i in blocked, "cwd": cwd,
             "input": {x: v for x, v in (b.get("input") or {}).items() if x in KEEP}} for i, (r, b, cwd) in tools.items()]
    carries = False
    for session in {f.split(os.sep + "subagents" + os.sep)[0] + ".jsonl" for f, _ in subs}:
        if os.path.isfile(session):
            for m in messages(session, names(R)):
                usage.setdefault(m["id"], ("controller", m.get("usage") or {}))
            carries = carries or other_run(session, R)
    out = {"implementer": 0, "reviewers": 0, "controller": 0}
    inp = reads = hour = 0
    for r, u in usage.values():
        out[r] += u.get("output_tokens", 0)
        reads += u.get("cache_read_input_tokens", 0)
        inp += u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0) + u.get("cache_read_input_tokens", 0)
        hour += (u.get("cache_creation") or {}).get("ephemeral_1h_input_tokens", 0)
    ix = index(R) if callable(index) else index
    # D21: a UI review with 0 browser calls shows here; a call inside a Code Mode script is its own (virtual) entry
    browser = sum(1 for x in rows if x["role"] == "reviewers" and "playwright" in x["tool"] and "browser_" in x["tool"])
    script = sum(1 for x in rows if x["role"] == "reviewers" and x["tool"] == "Bash" and drives_browser(x["input"].get("command", ""), x.get("cwd")))
    return (f"Tokens: output {k(sum(out.values()))} (implementer {k(out['implementer'])}, reviewers "
            f"{k(out['reviewers'])}, controller {k(out['controller'])}"
            f"{' (the session also carries another run)' if carries else ''}), input {k(inp)} "
            f"({round(100 * reads / inp) if inp else 0}% cache reads), 1-hour cache writes {k(hour)}; "
            f"reviewer browser calls {browser + script}{f' ({script} by script)' if script else ''}; {share(rows, ix)}"), rows


DRIVERS = {"playwright", "puppeteer"}
BROWSERS = re.compile(r"(?i)(chromium(-browser)?|(google-)?chrome(-stable)?|google chrome|firefox|webkit|minibrowser)")
# an import statement at a line start or after a ";" (Python, or JS `import ... from`), or a require() anywhere
IMPORTS = re.compile(r"(?m)(?:^|;)[ \t]*(?:(?:from|import)[ \t]+['\"]?@?(?:playwright|puppeteer)\b"
                     r"|import\b[^;\n]*?\bfrom[ \t]*['\"]@?(?:playwright|puppeteer)\b)"
                     r"|\brequire\(\s*['\"]@?(?:playwright|puppeteer)\b")
LAUNCHERS = {"npx", "bunx", "pnpx", "pnpm", "yarn", "uvx", "npm", "uv"}
STEPS = {"exec", "dlx", "run", "x"}                 # a launcher's own word before the program it runs
VALUED = {"--with", "--from", "-p", "--package", "--python"}   # a launcher option whose value is the next word
NO_BROWSER = {"install", "install-deps", "--version"}        # a driver call that starts no browser
INTERP = re.compile(r"python[\d.]*|node|deno|bun")


def heredocs(cmd):
    """[(line, body), ...]: each heredoc's opening line and its body (no_heredocs' reading)."""
    out, end = [], None
    for line in cmd.split("\n"):
        if end is not None:
            if line.strip() == end:
                end = None
            else:
                out[-1][1].append(line)
            continue
        m = HEREDOC.search(ARITH.sub("", line))
        if m:
            end = m.group(1)
            out.append((line, []))
    return [(line, "\n".join(body)) for line, body in out]


def imports_driver(path):
    """True when the regular file at an absolute path (its first 1 MB) imports a browser driver; an unreadable one, a
    FIFO or a device (/dev/stdin) does not and is never opened."""
    if not os.path.isfile(path):
        return False
    try:
        with open(path, "rb") as f:
            return bool(IMPORTS.search(f.read(1_000_000).decode(errors="replace")))
    except OSError:
        return False


def program(part):
    """(prog, words): the program a pipe part runs, past its launchers, an @version and `-m`."""
    w, _ = words(part)
    while w and os.path.basename(w[0]) in LAUNCHERS:
        w = w[1:]
        while w and (w[0].startswith("-") or w[0] in STEPS):
            w = w[2:] if w[0] in VALUED else w[1:]
    if not w:
        return "", w
    name = re.sub(r"(?<=.)@[^/@]*$", "", w[0])       # playwright@1.48, @playwright/test@1.48
    prog = name if name.startswith("@") else os.path.basename(name)
    if INTERP.fullmatch(prog) and "-m" in w:
        w = w[w.index("-m") + 1:]                   # python -m playwright: the module is the program
        prog = w[0] if w else ""
    return prog, w


def drives_browser(cmd, cwd=None):
    """D12: a Bash command runs a browser driver: playwright or puppeteer as the program (also through npx, npm or pnpm
    exec, pnpm dlx, uv run and the like, with an @version, or `-m`; never its install, install-deps or --version),
    an inline script (`-c`, `-e`), a heredoc or a script file that imports one, or a browser binary with a headless
    flag.
    A relative script path is read against the last `cd` before it in the command, else against cwd (the transcript
    line's); with neither, it is not read.
    A `cd` inside a subshell `( )` holds up to the word that closes it.
    shortcut: a cd through a variable (`cd "$D"`), `cd -`, `pushd` and `popd`, a subshell inside a subshell, a cd in
    an earlier Bash call that the line's cwd does not show, and a script removed before the record are not read; a
    `require('<driver>')` inside a string still counts (no parser that knows quotes; this run's real data: 6 such
    calls, all from KISS's own detector tests); upgrade when a reviewer's count looks wrong (too low or too high)."""
    for line, body in heredocs(cmd):                # an interpreter in the statement that feeds the heredoc
        if IMPORTS.search(body) and any(INTERP.fullmatch(program(part)[0]) for st in statements(line)
                                        if any("<<" in p for p in st) for part in st):
            return True
    here, before = cwd, None                        # before: (the folder outside an open subshell,)
    for st in statements(cmd):
        if st and st[0].lstrip().startswith("(") and before is None:
            before, st = (here,), [st[0].lstrip()[1:]] + st[1:]
        closes = bool(st) and before is not None and st[-1].rstrip().endswith(")")
        if closes:
            st = st[:-1] + [st[-1].rstrip()[:-1]]
        cd, _ = words(st[0]) if st else ([], False)
        if cd[:1] == ["cd"] and len(cd) == 2:       # cd <dir>: where a later relative script path is read
            here = os.path.join(here or "", cd[1]) if here or os.path.isabs(cd[1]) else None
        for part in st:
            prog, w = program(part)
            if not w:
                continue
            if prog in DRIVERS or prog.startswith("@playwright/"):
                if not (w[1:2] and w[1] in NO_BROWSER):
                    return True
                continue
            if INTERP.fullmatch(prog) and any(IMPORTS.search(x) for x in w[1:]):
                return True
            arg = next((x for x in w[1:] if not x.startswith("-")), "")
            if INTERP.fullmatch(prog) and arg and (here or os.path.isabs(arg)) and imports_driver(os.path.join(here or "", arg)):
                return True
            if BROWSERS.fullmatch(prog) and any(x.lstrip("-").startswith("headless") for x in w[1:]):
                return True
        if closes:                                  # the subshell ends: its cd no longer holds
            here, before = before[0], None
    return False


def measure(R, index=index):
    """`metrics.py R`: the token part from the transcripts, else the v2 share from R/calls.jsonl, else a refusal."""
    R = os.path.abspath(R)
    line = tokens(R, index)
    if line != NA:
        return line
    path = os.path.join(R, "calls.jsonl")
    try:
        with open(path) as f:
            rows = [json.loads(x) for x in f if x.strip()]
    except (OSError, ValueError):
        sys.exit(f"metrics.py: no transcripts of {R} and no readable {path}: nothing to measure")
    return f"{share(rows, index(R) if callable(index) else index)}; from {path} (the tokens are in metrics.md)"


def lane(path):
    """" 1" or " 2" when the agent's first message names it as one of two implementers, else ""."""
    with open(path, errors="replace") as fh:
        found = re.search(r"You are implementer ([12]) of 2\b", fh.readline())
    return " " + found.group(1) if found else ""


def started(path):
    """The first time that a transcript names, or ""."""
    with open(path, errors="replace") as fh:
        return next((t.group(1) for t in (re.search(r'"timestamp": ?"([^"]+)"', line) for line in fh) if t), "")


def context(R):
    """One line per subagent. Only the newest implementer of a lane still works: the others are "replaced", with no mark.
    shortcut: a replaced reviewer keeps its mark, because one run has several at work; upgrade when the record names each one's round."""
    subs = subagents(os.path.abspath(R))
    if not subs:
        return NA
    newest = {lane(f): f for _, f in sorted((started(f), f) for f, r in subs if r == "implementer")}
    lines = []
    for f, r in sorted(subs):
        u = {}
        for m in messages(f):
            u = m.get("usage") or {}
        n = u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0) + u.get("cache_read_input_tokens", 0)
        agent = os.path.basename(f)[len("agent-"):-len(".jsonl")]
        lines.append(f"{r.rstrip('s')}{lane(f) if r == 'implementer' else ''} {agent}: context {n}" + (
            "; replaced" if r == "implementer" and newest[lane(f)] != f
            else f"; near or past {BOUND // 1000}k: start a new one at this boundary" if n * 10 >= BOUND * 9 else ""))
    return "\n".join(lines)


def refusal(R):
    """Why --record must not write (D9), or "": the last `Full check at <sha>: <result>` line of R/decisions.md must
    be a pass, at W's HEAD (its full sha or a prefix of 7 or more characters), and no remote proof may be open, or failed
    at that HEAD; W comes from R/run.json."""
    try:
        with open(os.path.join(R, "run.json")) as f:
            W = json.load(f)["W"]
    except (OSError, KeyError, ValueError, TypeError):
        return f"no W in {R}/run.json"
    try:
        with open(os.path.join(R, "decisions.md")) as f:
            text = f.read()
    except OSError:
        text = ""
    checks = list(re.finditer(r"^\W*Full check at `?([0-9a-fA-F]+)`?: *(.*)$", text, re.M))
    if not checks:
        return f"no `Full check at <sha>: <result>` line in {R}/decisions.md: run the full check at HEAD first"
    sha, result = checks[-1].groups()
    if not re.match(r"pass(ed)?\b", result, re.I):
        return f"the last full check in {R}/decisions.md did not pass: {result}"
    head = subprocess.run(["git", "-C", W, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    if len(sha) < 7 or not head or not head.startswith(sha.lower()):
        return f"the last full check in {R}/decisions.md ran at {sha}, not at W's HEAD {head or '(none)'}: run it at HEAD"
    if re.match(r"pass(ed)? \(remote proof\)", result, re.I) and (head, "pass") not in proof.LINE.findall(text):
        return f"the last full check in {R}/decisions.md names a remote proof, and it has no `Remote proof at {head}: pass` line"
    proofs = list(proof.LINE.finditer(text))
    # once no proof can run again, a local pass written below a failure at HEAD clears it
    unran = proof.spent([p.group(2) for p in proofs])
    for p in proofs:                              # a failure at an older commit does not hold the close; an open proof does
        at, result = p.groups()
        line = f"`Remote proof at {at}: {result}` in {R}/decisions.md"
        if result.startswith("fail"):
            if at == head and not (unran and checks[-1].start() > p.start()):
                return f"{line}: fix the failed test; the new commit gets its own proof or full check"
        elif not result.startswith(("pass", "could not run")):
            return f"{line}: wait for its result, or run it again (proof.py)"
    return ""


def filled(R, line, now=time.time):
    """The controller's line with the fields the run's records hold (D4, D11): the subagent count from the transcripts,
    the minutes used and the owner wait from R/run.json; a typed value is replaced, with a note on stderr. A field the
    records do not hold (no transcripts, no START) stays as typed."""
    fields = []
    subs = subagents(R)
    if subs:
        fields.append((r"subagents \d+", f"subagents {len(subs)}", "the transcripts"))
    try:
        with open(os.path.join(R, "run.json")) as f:
            run = json.load(f)
    except (OSError, ValueError):
        run = {}
    if isinstance(run, dict) and "START" in run:
        waits = sum(run.get("WAITS", [])) + sum(run.get("PRE_WAITS", []))   # D10: the clock leaves out only WAITS
        fields.append((r"minutes \d+ of \d+(?: \(owner wait \d+ left out\))?",
                       f"minutes {round(prompt.elapsed(run, now) / 60)} of {prompt.budget(R) // 60} (owner wait {round(waits / 60)} left out)",
                       "R/run.json"))
    for pattern, value, source in fields:
        typed = re.search(pattern, line)
        if typed and typed.group(0) != value:
            print(f"metrics.py: typed {typed.group(0)}, recorded {value} (from {source})", file=sys.stderr)
        if typed:
            line = line[:typed.start()] + value + line[typed.end():]
        elif value.startswith("subagents"):
            line = re.sub(r"^(\W*Metrics:)\s*", lambda m: f"{m.group(1)} {value}, ", line, count=1) if re.match(r"\W*Metrics:", line) else f"{value}, {line}"
        else:
            line = f"{line.rstrip()}, {value}"
    return line


def planned(R):
    """What the plan of R/lanes.json promised and how long the build took (the clock at the last mark), or "" with no plan."""
    try:
        with open(os.path.join(R, "lanes.json")) as f:
            p = json.load(f)
        saved, one, n = p["one"] - p["span"], p["one"], len(p["lanes"])
    except (OSError, ValueError, KeyError, TypeError):
        return ""
    try:
        with open(os.path.join(R, "marks.json")) as f:
            built = f"{round(max(m['s'] for m in json.load(f).values() if m['s'] is not None) / 60)} min"
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        built = "unknown"
    minutes = prompt.PER_TICKET_S // 60
    return f"; plan: implementers {n}, {saved * minutes} of {one * minutes} min of building saved, the build took {built}"


def record(R, line, now=time.time):
    """Print the full line, then put it in R's runs folder's metrics.md: a rerun replaces its line in place, a new
    run's line goes at the end, every other line stays. The book is replaced whole, so a failed write keeps it.
    Refused, before any write, without a passed full check at W's HEAD (refusal)."""
    R = os.path.abspath(R)
    why = refusal(R)
    if why:
        sys.exit(f"metrics.py --record refused: {why}")
    part, calls = measured(R)
    full = re.sub(r"[\r\n]", " ", f"{filled(R, line, now)}; {part}{planned(R)}")
    print(full)
    if calls is not None:                     # no transcripts: an earlier calls.jsonl stays
        whole(os.path.join(R, "calls.jsonl"), "".join(json.dumps(c) + "\n" for c in calls))
    book = os.path.join(os.path.dirname(R), "metrics.md")
    mine = f"- {os.path.basename(R)}: "
    try:
        with open(book) as f:
            rows = f.read().splitlines()
    except FileNotFoundError:
        rows = []
    at = next((i for i, x in enumerate(rows) if x.startswith(mine)), len(rows))
    rows[at:at + 1] = [mine + full]
    whole(book, "\n".join(rows) + "\n")
    sys.stdout.write(feedback().step(11, "kiss-harness", os.environ))   # D11: "" when the mode is off
    return full


def feedback():
    """rules/feedback.py, by path (its folder is no package): the feedback switch's one home."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("feedback", os.path.join(prompt.ROOT, "rules", "feedback.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def last(path):
    """`--last`: a subagent's whole last report: each text after its last tool call and the last message it got, in file
    order (a report can be split over messages). An unfinished or cut one is refused, and nothing is printed."""
    texts, error = [], False
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                try:
                    row = json.loads(line)
                except ValueError:                # a line still being written
                    continue
                m = row.get("message") if isinstance(row, dict) and row.get("type") in ("assistant", "user") else None
                if not isinstance(m, dict):
                    continue
                error = row.get("isApiErrorMessage") is True
                if row["type"] == "user":         # a tool result or a new message: the text before it does not answer it
                    texts = []
                    continue
                content = m.get("content")
                for b in content if isinstance(content, list) else []:
                    if isinstance(b, dict) and b.get("type") == "tool_use":
                        texts = []
                    elif isinstance(b, dict) and b.get("type") == "text" and str(b.get("text", "")).strip():
                        texts.append(b["text"])
    except (OSError, UnicodeDecodeError) as e:
        sys.exit(f"metrics.py --last: cannot read {path} ({type(e).__name__})")
    if error:                                     # an earlier text would be a partial report: none is printed
        sys.exit(f"metrics.py --last: the last assistant message is an API error: {path}")
    if not texts:
        sys.exit(f"metrics.py --last: no finished report, the agent still works or was stopped: {path}")
    text = "\n\n".join(texts)
    try:                                          # each report ends with a json block: a cut one has none, or a broken one
        json.loads(re.findall(r"```json\s*\n(.*?)\n\s*```", text, re.S)[-1])
    except (IndexError, ValueError):
        sys.exit(f"metrics.py --last: the last message has no whole json block, so it is no whole report: {path}")
    return text


def whole(path, text):
    """Replace a file whole: a temporary file and a rename, so a failed write keeps the old file."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f"{path}.{os.getpid()}.tmp"
    try:
        with open(tmp, "w") as f:
            f.write(text)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def selftest():
    import tempfile
    global FAKE
    FAKE = {"repo": "/w", "W": "/w", "exts": {".py"}, "holds": {"read", "build", "Lsp.read"}.__contains__}

    def user(text, ts="2026-01-01T09:00:00.000Z"):
        return {"type": "user", "timestamp": ts, "message": {"role": "user", "content": text}}

    def said(mid, out, inp, write, read, hour=0, tools=()):
        return {"type": "assistant", "message": {"id": mid, "role": "assistant", "content": [
            {"type": "tool_use", "id": f"{mid}-{n}", "name": t, "input": c if isinstance(c, dict) else {"command": c} if c else {}}
            for n, (t, c) in enumerate(tools)], "usage": {
            "input_tokens": inp, "output_tokens": out, "cache_creation_input_tokens": write,
            "cache_read_input_tokens": read,
            "cache_creation": {"ephemeral_1h_input_tokens": hour, "ephemeral_5m_input_tokens": write - hour}}}}

    def put(path, rows, kind=None, tid=None):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w") as f:
            f.write("".join(json.dumps(r) + "\n" for r in rows))
        if kind:
            with open(path[:-len(".jsonl")] + ".meta.json", "w") as f:
                json.dump({"agentType": kind, "toolUseId": tid}, f)

    R = "/x/runs/r7"
    with tempfile.TemporaryDirectory() as C:
        os.environ["CLAUDE_CONFIG_DIR"] = C
        assert tokens(R) == NA, "an empty config folder"
        S = os.path.join(C, "projects", "-x", "s1")
        m1 = said("m1", 1200, 10, 2000, 0, hour=2000, tools=[("Bash", "cd /w && codegraph explore -p /w 'a b'"),
                                                              ("mcp__codegraph__codegraph_explore", None)])
        put(os.path.join(S, "subagents", "agent-a1.jsonl"), [
            user(f"You are the implementer. R = {R}"), m1, m1,           # a message written twice counts once
            said("m2", 800, 5, 0, 3000, tools=[("Bash", "pytest -q | grep x"), ("Bash", "grep -rn x src"),
                                               ("Grep", None), ("Bash", 'grep -n "def read" app.py'),
                                               ("Read", {"file_path": "/w/app.py"}), ("Read", {"file_path": "/w/notes.md"}),
                                               ("Bash", 'grep -rn "def build" src'), ("Bash", 'python3 -I "/h/briefs.py" R /w br T-1')]),
            {"type": "user", "message": {"role": "user", "content": [                 # a hook blocked m2-6: it never ran
                {"type": "tool_result", "tool_use_id": "m2-6", "content": "PreToolUse:Bash hook error: use codegraph"}]}}],
            "kiss:kiss-implementer", "c-1")
        put(os.path.join(S, "subagents", "agent-a2.jsonl"), [
            user(f"You are the reviewer of {R}/tickets.json"),
            said("m3", 1400, 100, 1000, 2000, tools=[("Bash", "python3 -I /h/cgcallers.py f -p /w | grep lsp")])],
            "kiss:kiss-reviewer", "c-2")
        put(os.path.join(S, "subagents", "agent-a3.jsonl"), [               # its prompt names another run: left out
            user("You are the implementer. R = /x/runs/r7-old"), user(f"later it reads {R}"),
            said("m4", 9000, 9000, 0, 0, tools=[("Grep", None)])],
            "kiss:kiss-implementer", "c-9")
        put(os.path.join(S, "subagents", "agent-a4.jsonl"), [               # its own run first, R later: left out
            user(f"You review /x/runs/r8; one input is {R}/review-1.md"), said("m10", 5000, 5000, 0, 0)],
            "kiss:kiss-reviewer")
        agent = ("Agent", {"prompt": "go"})          # the controller session: it ran `prompt.py start` on R, then 4 Agent calls
        put(S + ".jsonl", [said("m0", 7000, 7000, 0, 0), user(f"start the run in {R}", "2026-01-01T10:00:00.000Z"),   # m0: before R
                           said("c", 0, 0, 0, 0, tools=[("Bash", f'R={R}; python3 -I "$HB/scripts/prompt.py" start "$R" W=/w'),
                                                        agent, agent, agent, agent]),
                           said("m5", 600, 1, 500, 4000, tools=[("Grep", None)]),
                           said("c2", 0, 0, 0, 0, tools=[("Bash", f'python3 -I /h/metrics.py {R} --record "Metrics: x"'), agent])])
        late = said("m12", 0, 0, 0, 0, tools=[("Grep", {"pattern": "read"})] * 9)
        put(os.path.join(S, "subagents", "agent-a10.jsonl"), [user(f"Audit {R}"), late], "kiss:kiss-reviewer", "c2-1")   # after the record
        put(os.path.join(S, "subagents", "agent-a9.jsonl"), [user(f"You are the reviewer of {R}"), late], "kiss:kiss-reviewer", "zz-1")  # no Agent call
        S3 = os.path.join(C, "projects", "-y", "s3")                       # another run's start ends the window
        put(S3 + ".jsonl", [said("p", 0, 0, 0, 0, tools=[("Bash", "cd /y && python3 -I /h/prompt.py start /y/.kiss/runs/q1 W=/y"), agent,
                                                         ("Bash", "cat > /y/n.md <<'EOF'\nprompt.py start /y/.kiss/runs/q2\nEOF"), agent,
                                                         ("Bash", "python3 -I /h/prompt.py start /y/.kiss/runs/q2 W=/y"), agent])])
        assert agent_calls(S3 + ".jsonl", "q1") == {"p-1", "p-3"} and agent_calls(S3 + ".jsonl", "q2") == {"p-5"}, "a heredoc's text starts no run"
        assert agent_calls(S3 + ".jsonl", "q3") == set()
        S4 = S3 + "-var"                             # a start with no literal name is no other run's: only a literal one ends the scan
        put(S4 + ".jsonl", [said("p", 0, 0, 0, 0, tools=[("Bash", "python3 -I /h/prompt.py implementer /y/.kiss/runs/q1"), agent,
                                                         ("Bash", 'python3 -I /h/prompt.py start "$R" W=/y'), agent,
                                                         ("Bash", "python3 -I /h/prompt.py start /y/.kiss/runs/q2 W=/y"), agent])])
        assert agent_calls(S4 + ".jsonl", "q1") == {"p-1", "p-3"} and agent_calls(S4 + ".jsonl", "q2") == {"p-5"}, agent_calls(S4 + ".jsonl", "q1")
        S2 = os.path.join(C, "projects", "-x", "s2")                       # another session whose agent names R: the 1.00 case
        put(S2 + ".jsonl", [said("d", 0, 0, 0, 0, tools=[agent])])
        put(os.path.join(S2, "subagents", "agent-a7.jsonl"), [user(f"You are the implementer. R = {R}"), late], "kiss:kiss-implementer", "d-0")
        # worked example: output 1200+800, 1400, 600 = 4000; input 2010+3005+3100+4501 = 12616, reads 9000 = 71%;
        # 1-hour writes 2000; CodeGraph 4 (codegraph explore, MCP explore, cgcallers, briefs.py: 1 seed script),
        # symbol searches 1 (def read), code reads 1 (app.py, not notes.md); apart: literal 2 (grep -rn x, an empty
        # Grep), 2 greps after a pipe, 1 blocked (def build); share 4 / (4 + 1 + 1); the controller's Grep is not counted
        want = ("Tokens: output 4k (implementer 2k, reviewers 1k, controller 1k), input 13k (71% cache reads), "
                "1-hour cache writes 2k; reviewer browser calls 0; CodeGraph share (v2) 0.67 (CodeGraph 4, of it seed scripts 1; symbol searches 1; "
                "code reads 1; apart: literal searches 2, greps after a pipe 2, on docs or data 0, counts 0, blocked 1)")
        assert tokens(R) == want.split("; CodeGraph share")[0] + "; CodeGraph share (v2) n/a (no CodeGraph index)", tokens(R)
        got = tokens(R, index=FAKE)
        assert got == want, got
        assert tokens(R + "/", index=FAKE) == want, "a trailing slash names the same run"
        with open(S + ".jsonl", "a") as f:                       # it only names run r8's folder (a review input)
            f.write(json.dumps(user("read /x/runs/r8/review-1.md", "2026-01-01T11:00:00.000Z")) + "\n")
        assert tokens(R, index=FAKE) == want, "a name of another run's folder is not its work"
        put(os.path.join(S, "subagents", "agent-a8.jsonl"), [               # run r8's agent, started in R's window
            user("You are the implementer. R = /x/runs/r8", "2026-01-01T11:00:01.000Z")], "kiss:kiss-implementer")
        assert tokens(R, index=FAKE) == want.replace("controller 1k", "controller 1k (the session also carries another run)"), tokens(R, index=FAKE)
        os.remove(os.path.join(S, "subagents", "agent-a8.jsonl"))
        assert tokens("/x/runs/none") == NA
        assert context("/x/runs/none") == NA
        put(os.path.join(S, "subagents", "agent-a5.jsonl"), [
            user(f"You are the implementer. R = {R}", "2026-01-01T09:30:00.000Z"), said("m6", 1, 1, 0, 399_999), said("m7", 1, 1, 1000, 349_999)],
            "kiss:kiss-implementer", "c-3")
        put(os.path.join(S, "subagents", "agent-a6.jsonl"), [
            user(f"You are the reviewer of {R}"), said("m8", 1, 1, 0, 500_000), said("m9", 1, 2, 998, 313_999)],
            "kiss:kiss-reviewer", "c-4")
        # a1's last request 5 + 0 + 3000; a2's 100 + 1000 + 2000; a5's 351,000 is past the bound; a6's 314,999 is
        # under 90% of it (D17), though its earlier request was larger
        assert context(R).splitlines() == [
            "implementer a1: context 3005; replaced", "reviewer a2: context 3100",
            "implementer a5: context 351000; near or past 350k: start a new one at this boundary",
            "reviewer a6: context 314999"], context(R)
        for n in (315_000, 349_784):                                        # D17: marked from 90% of the bound
            put(os.path.join(S, "subagents", "agent-a6.jsonl"), [user(f"You are the reviewer of {R}"), said("m9", 1, 2, 998, n - 1000)],
                "kiss:kiss-reviewer", "c-4")
            assert context(R).splitlines()[-1] == f"reviewer a6: context {n}; near or past 350k: start a new one at this boundary", context(R)
        # two implementers: each is named by its number, and the tokens count both
        two, S9 = "/x/runs/r9", os.path.join(C, "projects", "-x", "s9")
        put(S9 + ".jsonl", [said("k", 0, 0, 0, 0, tools=[("Bash", f'python3 -I /h/prompt.py start {two} W=/w'), agent, agent, agent])])
        for n in (1, 2):
            put(os.path.join(S9, "subagents", f"agent-b{n}.jsonl"), [
                user(f"You are the implementer of x. R = {two}. You are implementer {n} of 2: your tickets are T-{n}."),
                said(f"w{n}", 2000 * n, 1, 0, 9)], "kiss:kiss-implementer", f"k-{n}")
        assert context(two).splitlines() == ["implementer 1 b1: context 10", "implementer 2 b2: context 10"], context(two)
        newer = os.path.join(S9, "subagents", "agent-b0.jsonl")                # lane 2's next one: the newest by time, not by name
        put(newer, [user(f"You are the implementer of x. R = {two}. You are implementer 2 of 2: go on.", "2026-01-01T09:30:00.000Z"),
                    said("w0", 0, 1, 0, 9)], "kiss:kiss-implementer", "k-3")
        assert context(two).splitlines() == ["implementer 2 b0: context 10", "implementer 1 b1: context 10", "implementer 2 b2: context 10; replaced"], context(two)
        assert "(implementer 6k," in tokens(two, index=FAKE), tokens(two, index=FAKE)
        global BOUND
        BOUND, keep = 3_000, BOUND                                          # the mark's number is the bound's
        assert context(R).splitlines()[1] == "reviewer a2: context 3100; near or past 3k: start a new one at this boundary", context(R)
        BOUND = keep
        S4 = os.path.join(C, "projects", "-x", "s4")                       # the run resumed in a second session (D16)
        put(S4 + ".jsonl", [said("f", 0, 0, 0, 0, tools=[("Bash", f'python3 -I /h/prompt.py fix "{R}" ROUND=1 ELAPSED=9'), agent])])
        put(os.path.join(S4, "subagents", "agent-a11.jsonl"), [user("Read progress.md first"), said("m13", 1, 1, 0, 0)], "kiss:kiss-implementer", "f-1")
        assert sorted(os.path.basename(f) for f, _ in subagents(R)) == [f"agent-a{n}.jsonl" for n in (1, 11, 2, 5, 6)], subagents(R)
        os.remove(os.path.join(S4, "subagents", "agent-a11.jsonl"))
    # fix round 4, F15: a prompt.py call on the run after a record reopens the window; the agents before it stay out
    with tempfile.TemporaryDirectory() as C:
        os.environ["CLAUDE_CONFIG_DIR"] = C
        agent = ("Agent", {"prompt": "go"})
        for run, tools_, agents_, want in (                    # each Agent call's subagent, named in call order
                ("f15a", ["prompt", agent, "record", "prompt", agent], "AB", ["A", "B"]),
                ("f15b", ["prompt", agent, "record", agent], "AC", ["A"]),
                ("f15c", ["prompt", agent, "record", agent, "prompt", agent], "ACB", ["A", "B"])):
            R5 = "/x/runs/" + run
            S5 = os.path.join(C, "projects", "-x", run)
            bash_ = {"prompt": ("Bash", f"python3 -I /h/prompt.py fix {R5} ROUND=1"), "record": ("Bash", f'python3 -I /h/metrics.py {R5} --record "Metrics: x"')}
            put(S5 + ".jsonl", [said("k", 0, 0, 0, 0, tools=[bash_.get(x, x) if isinstance(x, str) else x for x in tools_])])
            names_ = iter(agents_)
            for i, x in enumerate(tools_):
                if x == agent:
                    put(os.path.join(S5, "subagents", f"agent-{next(names_)}.jsonl"), [user(f"You are the implementer. R = {R5}")], "kiss:kiss-implementer", f"k-{i}")
            got = sorted(os.path.basename(f)[6:-6] for f, _ in subagents(R5))
            assert got == want, (run, got)
    bash = lambda cmd, done=False: call_kinds("Bash", {"command": cmd}, FAKE, done)
    for cmd, want in (('grep -n "a\\|b" notes.md', ["docs"]), ('grep -rn "two words" docs/', ["docs"]),
                      ("grep -n foo app.py 2>/dev/null", ["literal"]), ("grep -A 3 foo app.py", ["literal"]),
                      ('grep -n "def read" app.py', ["symbol"]), ("grep -rn 'Lsp.read(' src", ["symbol"]),
                      ('grep -n "color: red" app.css', ["literal"]), ("grep -c read app.py", ["count"]),
                      ("grep -rn read src | wc -l", ["count"]), ("pytest -q | grep -n read", ["pipe"]),
                      ("cat app.py | grep -n read", ["read", "symbol"]), ("x=$(grep -rln read src); echo $x", ["symbol"]),
                      ("grep -rn read /s/copy/app.py", ["docs"]), ("cd /s/copy && grep -rn read src", ["docs"]),
                      ("cd /w && grep -rn read src", ["symbol"]), ("find . -name x", ["literal"]),
                      ('python3 -I "/h/x/briefs.py" "/r" "/w" b T-1', ["seed"]), ("python3 -I /h/callcheck.py -p /w --cached", ["seed"]),
                      ("cgcallers read -p /w", ["cg"]), ("rtk codegraph node -p /w read", ["cg"]), ("codegraph sync -q /w", []),
                      ("cat app.py", ["read"]), ("sed -n 1,9p app.py", ["read"]), ("head -5 notes.md", []),
                      ("cat > app.py <<'EOF'\ngrep -rn read src\ncodegraph explore a\nEOF", []),
                      ("python3 - <<EOF | grep ok\ngrep x y\nEOF\ngrep -rn read src", ["pipe", "symbol"]),
                      ("echo $((1<<N))\ngrep -rn read src", ["symbol"]), ("for f in *.py; do grep -n read \"$f\"; done", ["symbol"]),
                      ("grep -e read -e build x.json y.md", ["docs"]), ("grep --include=*.md -rn read .", ["docs"])):
        assert bash(cmd) == want, (cmd, bash(cmd))
    assert bash("grep -rn 'def read' src", True) == ["blocked"], "a call a hook blocked never ran"
    with tempfile.TemporaryDirectory() as t:                # D7: each refused form is blocked; a plain result is not
        res = lambda i, text, err=True: {"type": "tool_result", "tool_use_id": i, "content": text, **({"is_error": True} if err else {})}
        rows = [res("h", "PreToolUse:Bash hook error: no"), res("a", "The server-side auto mode classifier gave no verdict"),
                res("s", "<tool_use_error>Blocked: sleep 30 is not allowed</tool_use_error>"),
                res("ok", "The server-side auto mode classifier", False), res("out", "<tool_use_error>Blocked: x", False),
                res("err", "<tool_use_error>File does not exist.</tool_use_error>")]
        with open(os.path.join(t, "a.jsonl"), "w") as fh:
            fh.write(json.dumps({"type": "user", "message": {"role": "user", "content": rows}}) + "\n")
        assert blocked_ids(os.path.join(t, "a.jsonl")) == {"h", "a", "s"}, blocked_ids(os.path.join(t, "a.jsonl"))
    for argv, want in ((["grep", "-n", "foo", "app.py", "2>/dev/null"], ("foo", ["app.py"])), (["grep", "-A", "3", "foo", "app.py"], ("foo", ["app.py"])),
                       (["grep", "-e", "a", "-e", "b", "x"], ("a", ["x"])), (["grep", "-rn", "--include=*.py", "f", "."], ("f", ["."]))):
        assert grep_args(argv)[:2] == want, (argv, grep_args(argv))
    for tool, inp, want in (("Read", {"file_path": "/w/app.py"}, ["read"]), ("Read", {"file_path": "/w/notes.md"}, []),
                            ("Read", {"file_path": "/s/copy/app.py"}, []), ("Glob", {"pattern": "**/*.py"}, ["literal"]),
                            ("Grep", {"pattern": "def read", "path": "/w/src"}, ["symbol"]), ("Grep", {"pattern": "x", "glob": "*.md"}, ["docs"]),
                            ("Grep", {"pattern": "read", "output_mode": "count"}, ["count"]), ("mcp__codegraph__codegraph_explore", {}, ["cg"])):
        assert call_kinds(tool, inp, FAKE) == want, (tool, inp, call_kinds(tool, inp, FAKE))
    import contextlib, io
    with tempfile.TemporaryDirectory() as t, contextlib.redirect_stdout(io.StringIO()):   # the metrics record
        os.environ["CLAUDE_CONFIG_DIR"] = os.path.join(t, "no-config")
        W = os.path.join(t, "my work tree")                                 # a scratch git repo: two commits
        os.makedirs(W)
        g = lambda *a: subprocess.run(["git", "-C", W, *a], capture_output=True, text=True, check=True).stdout.strip()
        g("init", "-q"), g("config", "user.name", "t"), g("config", "user.email", "t@example.com")
        g("commit", "-q", "--allow-empty", "-m", "one")
        old = g("rev-parse", "HEAD")
        g("commit", "-q", "--allow-empty", "-m", "two")
        head = g("rev-parse", "HEAD")

        def run_folder(path, decisions, w=W):
            os.makedirs(path, exist_ok=True)
            with open(os.path.join(path, "run.json"), "w") as f:
                json.dump({"W": w}, f)
            with open(os.path.join(path, "decisions.md"), "w") as f:
                f.write(decisions)
            return path
        a, b, c = (run_folder(os.path.join(t, "repo", ".kiss", "runs", n), f"# D\n\nFull check at {head}: pass\n")
                   for n in ("2026-01-02-a", "2026-01-03-b", "2026-01-01-c"))
        book = os.path.join(t, "repo", ".kiss", "runs", "metrics.md")      # beside the run folders (R1)
        waited = "Metrics: subagents 2, minutes 95 of 330 (owner wait 30 left out)"
        assert record(b, waited) == waited + "; " + NA and open(book).read() == "- 2026-01-03-b: " + waited + "; " + NA + "\n"
        assert record(b, "Metrics: subagents 2") == "Metrics: subagents 2; " + NA
        record(a, "Metrics: subagents 3")
        record(c, "Metrics: subagents\r\n5")                              # R3: one line; R4: a new run at the end
        assert open(book).read() == ("- 2026-01-03-b: Metrics: subagents 2; " + NA + "\n"
                                     "- 2026-01-02-a: Metrics: subagents 3; " + NA + "\n"
                                     "- 2026-01-01-c: Metrics: subagents  5; " + NA + "\n"), open(book).read()
        record(a, "Metrics: subagents 4")                                    # a rerun replaces its line in place
        assert open(book).read().splitlines()[1] == "- 2026-01-02-a: Metrics: subagents 4; " + NA, open(book).read()
        os.mkdir(f"{book}.{os.getpid()}.tmp")                               # R2: a write error keeps the old lines
        try:                                                                # (a folder where the temporary file goes)
            record(a, "Metrics: subagents 9")
            raise AssertionError("a write over a folder must fail")
        except OSError:
            pass
        finally:
            os.rmdir(f"{book}.{os.getpid()}.tmp")
        assert len(open(book).read().splitlines()) == 3 and not glob.glob(book + ".*"), open(book).read()
        d = os.path.join(t, "repo", ".kiss", "runs", "2026-01-04-d")       # D9: the full check at HEAD, else a refusal
        os.makedirs(d)
        kept = open(book).read()
        for decisions, why in ((None, "run.json"), ("# D\n\nD1. x\n", "Full check at"),
                               (f"Full check at {head}: fail (2 tests)\n", "did not pass"),
                               (f"Full check at {head}: passes 3 of 4\n", "did not pass"), (f"Full check at {head}:\n", "did not pass"),
                               (f"Full check at {head}: pass\nFull check at {head[:7]}: fail\n", "did not pass"),
                               (f"Full check at {old}: pass\n", "HEAD"), (f"Full check at {old[:7]}: pass\n", "HEAD"),
                               (f"Full check at {head[:6]}: pass\n", "HEAD")):
            if decisions is not None:
                run_folder(d, decisions)
            try:
                record(d, "Metrics: subagents 1")
                raise AssertionError(f"must refuse: {decisions}")
            except SystemExit as x:
                assert x.code and why in str(x.code) and d in str(x.code), (decisions, x.code)
            assert open(book).read() == kept, decisions
        run_folder(d, "", w=os.path.join(t, "no such tree"))
        with open(os.path.join(d, "decisions.md"), "w") as f:
            f.write(f"Full check at {head}: pass\n")
        try:
            record(d, "Metrics: subagents 1")
            raise AssertionError("a W that is not a git repo must refuse")
        except SystemExit as x:
            assert "HEAD" in str(x.code), x.code
        for decisions in (f"Full check at {old}: fail\nFull check at {head[:7]}: pass\n", f"Full check at `{head}`: passed\n"):
            run_folder(d, decisions)
            assert record(d, "Metrics: subagents 1").startswith("Metrics: subagents 1;"), decisions
        by_ci = f"Full check at {head[:9]}: pass (remote proof)\n"               # F11: a pass by a remote proof needs that proof
        for text, why in ((by_ci, f"no `Remote proof at {head}: pass` line"), (f"Remote proof at {old}: pass\n" + by_ci, f"no `Remote proof at {head}: pass` line"),
                          (f"Remote proof at {head}: could not run: exit 2\n" + by_ci, f"no `Remote proof at {head}: pass` line"),
                          (f"Remote proof at {head}: pass\n" + by_ci, ""),
                          (by_ci.replace("pass", "passed"), f"no `Remote proof at {head}: pass` line"),
                          # F13: the local check of the fallback names the remote proof in its note
                          (f"Remote proof at {head}: could not run: exit 2\nFull check at {head}: pass (local: the remote proof could not run)\n", "")):
            run_folder(d, text)
            assert why in refusal(d) and bool(why) == bool(refusal(d)), (text, refusal(d))
        fails, once = f"Remote proof at {head}: fail\n", f"Remote proof at {old}: could not run: exit 2\n"
        unran = once.replace("not run", "not run again")                        # two in a row: no more proofs
        local = f"Full check at {head}: pass\n"                                 # F3: a local pass clears a failure that no proof can run again
        for text, why in ((fails + local, "fix the failed test"), (unran + fails + local, ""), (fails + unran + local, ""),
                          (once + fails + local, "fix the failed test"), (fails + once + local, "fix the failed test"),
                          (unran + local + fails, "fix the failed test"), (unran + fails + f"Full check at {head}: pass (remote proof)\n", "Remote proof at"),
                          (unran + fails + f"Full check at {old}: pass\n", "HEAD")):
            run_folder(d, text)
            assert why in refusal(d) and bool(why) == bool(refusal(d)) and "wait for" not in refusal(d), (text, refusal(d))
        for proofs, why in ((f"Remote proof at {head}: open\n", f"Remote proof at {head}: open"),            # D5: a remote proof
                            (f"Remote proof at {old}: open\nRemote proof at {head}: pass\n", f"Remote proof at {old}: open"),
                            (f"Remote proof at {head}: open; already on branch main\n", "already on branch main` in "),
                            (f"Remote proof at {head}: fail\n", f"Remote proof at {head}: fail"),
                            (f"Remote proof at {head}: fail: the command pushed this commit to branch main, which no yes covers\n",
                             "branch main, which no yes covers` in "),
                            (f"Remote proof at {old}: fail\nRemote proof at {head}: pass\n", ""), (f"Remote proof at {old}: fail\n", ""),
                            (f"Remote proof at {old}: could not run: exit 2\n", ""), (f"Remote proof at {head}: could not run: exit 2\n", ""), ("", "")):
            run_folder(d, f"Full check at {head}: pass\n" + proofs)
            kept = open(book).read()
            try:
                record(d, "Metrics: subagents 1")
                assert not why, f"must refuse: {proofs}"
            except SystemExit as x:
                assert why and why in str(x.code) and open(book).read() == kept, (proofs, x.code)
        assert open(book).read().splitlines()[3].startswith("- 2026-01-04-d: Metrics: subagents 1;"), open(book).read()
        assert not glob.glob(os.path.join(t, "repo", ".kiss", "runs", "*", "calls.jsonl")), "no transcripts: no calls.jsonl"
        C2 = os.path.join(t, "config")                                      # D8: --record saves each subagent tool call
        os.environ["CLAUDE_CONFIG_DIR"] = C2
        e = run_folder(os.path.join(t, "repo", ".kiss", "runs", "2026-01-05-e"), f"Full check at {head}: pass\n")
        S9 = os.path.join(C2, "projects", "-r", "s9")
        put(S9 + ".jsonl", [said("k", 1, 1, 0, 0, tools=[("Bash", f'python3 -I "/h/prompt.py" start "{e}" W=x'), ("Agent", {"prompt": "go"})])])
        b1 = os.path.join(S9, "subagents", "agent-b1.jsonl")
        tools = [("Bash", "grep -rn read src"), ("Read", {"file_path": "/w/app.py", "limit": 5}), ("Bash", "grep -rn 'def build' src"),
                 ("mcp__codegraph__codegraph_node", {"symbol": "read"}), ("Edit", {"file_path": "/w/app.py", "old_string": "a", "new_string": "b"})]
        put(b1, [user("go"), dict(said("b", 1, 1, 0, 0, tools=tools), cwd="/w"), {"type": "user", "message": {"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": "b-2", "content": "PreToolUse:Bash hook error: no"}]}}], "kiss:kiss-implementer", "k-1")
        calls = os.path.join(e, "calls.jsonl")
        record(e, "Metrics: subagents 1")
        rows = [json.loads(x) for x in open(calls)]
        assert rows == [{"role": "implementer", "tool": "Bash", "input": {"command": "grep -rn read src"}, "blocked": False, "cwd": "/w"},
                        {"role": "implementer", "tool": "Read", "input": {"file_path": "/w/app.py"}, "blocked": False, "cwd": "/w"},
                        {"role": "implementer", "tool": "Bash", "input": {"command": "grep -rn 'def build' src"}, "blocked": True, "cwd": "/w"},
                        {"role": "implementer", "tool": "mcp__codegraph__codegraph_node", "input": {}, "blocked": False, "cwd": "/w"},
                        {"role": "implementer", "tool": "Edit", "input": {"file_path": "/w/app.py"}, "blocked": False, "cwd": "/w"}], rows
        live = "CodeGraph share" + measure(e, index=FAKE).split("; CodeGraph share")[1]
        assert live == "CodeGraph share (v2) 0.33 (CodeGraph 1, of it seed scripts 0; symbol searches 1; code reads 1; apart: literal searches 0, greps after a pipe 0, on docs or data 0, counts 0, blocked 1)", live
        os.rename(C2, C2 + "-gone")                                         # the transcripts are gone: calls.jsonl measures
        assert measure(e, index=FAKE) == live + f"; from {calls} (the tokens are in metrics.md)", measure(e, index=FAKE)
        for gone in (b, d):                                                 # neither: refused, naming R
            try:
                measure(gone, index=FAKE)
                raise AssertionError(f"must refuse: {gone}")
            except SystemExit as x:
                assert x.code and gone in str(x.code), x.code
        os.rename(C2 + "-gone", C2)
        put(b1, [user("go"), said("b", 1, 1, 0, 0, tools=tools[:1])], "kiss:kiss-implementer", "k-1")
        record(e, "Metrics: subagents 1")                                   # a rerun replaces calls.jsonl whole
        assert len(open(calls).read().splitlines()) == 1, open(calls).read()
        put(b1, [user("go"), said("b", 1, 1, 0, 0, tools=tools[:2])], "kiss:kiss-implementer", "k-1")
        kept = open(book).read()
        os.rename(book, book + "-kept")                                     # the second write fails after the first:
        os.mkdir(book)                                                      # a folder where metrics.md goes (also as root)
        try:
            record(e, "Metrics: subagents 2")
            raise AssertionError("a write over a folder must fail")
        except OSError:
            pass
        finally:
            os.rmdir(book)
            os.rename(book + "-kept", book)
        assert len(open(calls).read().splitlines()) == 2 and open(book).read() == kept, "the first new, the second old and whole"
        with contextlib.redirect_stderr(io.StringIO()):                     # its note: the transcripts hold 1
            record(e, "Metrics: subagents 2")                               # a rerun makes both new
        assert len(open(calls).read().splitlines()) == 2 and "- 2026-01-05-e: Metrics: subagents 1;" in open(book).read()   # D11: the transcripts' count
        assert not glob.glob(os.path.join(os.path.dirname(book), "**", "*.tmp"), recursive=True)
        # D4, D11: --record fills the subagent count from the transcripts and the minutes and owner wait from run.json
        f_ = run_folder(os.path.join(t, "repo", ".kiss", "runs", "2026-01-06-f"), f"Full check at {head}: pass\n")
        with open(os.path.join(f_, "run.json"), "w") as f:
            json.dump({"W": W, "START": 1_000_000, "WAITS": [600, 1200]}, f)
        with open(os.path.join(f_, "tickets.json"), "w") as f:
            json.dump([{"id": "T-1"}, {"id": "T-2"}, {"id": "T-3"}], f)          # 3 x 10 min + 2 h = 150 min
        S10 = os.path.join(C2, "projects", "-r", "s10")
        put(S10 + ".jsonl", [said("q", 1, 1, 0, 0, tools=[("Bash", f'python3 -I "/h/prompt.py" start "{f_}" W=x'),
                                                         ("Agent", {}), ("Agent", {}), ("Agent", {})])])
        for n in (1, 2, 3):
            put(os.path.join(S10, "subagents", f"agent-q{n}.jsonl"), [user("go"), said(f"q{n}", 1, 1, 0, 0)], "kiss:kiss-implementer", f"q-{n}")
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            got = record(f_, "Metrics: subagents 9, fix rounds 1, rechecks 2, headless sessions 1", now=lambda: 1_000_000 + 7200)
        assert got.startswith("Metrics: subagents 3, fix rounds 1, rechecks 2, headless sessions 1, minutes 90 of 150 (owner wait 30 left out); "), got
        assert err.getvalue() == "metrics.py: typed subagents 9, recorded subagents 3 (from the transcripts)\n", err.getvalue()
        # the record shows the time the plan promised to save and the time the build took (the clock at the last mark)
        with open(os.path.join(f_, "lanes.json"), "w") as f:
            json.dump({"lanes": [["T-1", "T-2"], ["T-3"]], "one": 3, "span": 2, "could": 2}, f)
        for marked, took in (({"T-1": {"sha": "a", "s": 600}, "T-3": {"sha": "b", "s": 2040}}, "34 min"), ({}, "unknown")):
            with open(os.path.join(f_, "marks.json"), "w") as f:
                json.dump(marked, f)
            with contextlib.redirect_stderr(io.StringIO()):
                got = record(f_, "Metrics: fix rounds 0, rechecks 0, headless sessions 0", now=lambda: 1_000_000 + 7200)
            assert got.endswith(f"; plan: implementers 2, 10 of 30 min of building saved, the build took {took}"), got
        os.remove(os.path.join(f_, "lanes.json"))
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            got = record(f_, "Metrics: fix rounds 0, rechecks 0, headless sessions 0, minutes 5 of 6 (owner wait 7 left out)", now=lambda: 1_000_000 + 7200)
        assert got.startswith("Metrics: subagents 3, fix rounds 0, rechecks 0, headless sessions 0, minutes 90 of 150 (owner wait 30 left out); "), got
        assert err.getvalue() == "metrics.py: typed minutes 5 of 6 (owner wait 7 left out), recorded minutes 90 of 150 (owner wait 30 left out) (from R/run.json)\n", err.getvalue()
        with contextlib.redirect_stderr(io.StringIO()):                     # F17: waits past the wall time: 0, never negative
            got = record(f_, "Metrics: fix rounds 0, rechecks 0, headless sessions 0", now=lambda: 1_000_000 + 600)
        assert got.startswith("Metrics: subagents 3, fix rounds 0, rechecks 0, headless sessions 0, minutes 0 of 150 (owner wait 30 left out); "), got
        with open(os.path.join(f_, "run.json"), "w") as f:                  # D16: the owner's budget in run.json, not the computed one
            json.dump({"W": W, "START": 1_000_000, "WAITS": [600, 1200], "BUDGET": 22800}, f)
        with contextlib.redirect_stderr(io.StringIO()):
            got = record(f_, "Metrics: fix rounds 0, rechecks 0, headless sessions 0", now=lambda: 1_000_000 + 7200)
        assert got.startswith("Metrics: subagents 3, fix rounds 0, rechecks 0, headless sessions 0, minutes 90 of 380 (owner wait 30 left out); "), got
        with open(os.path.join(f_, "run.json"), "w") as f:                  # D10: the owner wait adds the waits before START
            json.dump({"W": W, "START": 1_000_000, "WAITS": [600, 1200], "PRE_WAITS": [600], "BUDGET": 22800}, f)
        with contextlib.redirect_stderr(io.StringIO()):
            got = record(f_, "Metrics: fix rounds 0, rechecks 0, headless sessions 0", now=lambda: 1_000_000 + 7200)
        assert got.startswith("Metrics: subagents 3, fix rounds 0, rechecks 0, headless sessions 0, minutes 90 of 380 (owner wait 40 left out); "), got
        # D11: --record prints the harness's feedback step (rules/feedback.py, step 11) after the line, only when the mode is on
        step11 = subprocess.run([sys.executable, "-I", os.path.join(prompt.ROOT, "rules", "feedback.py"), "11", "kiss-harness"],
                                env=dict(os.environ, KISS_FEEDBACK="1"), capture_output=True, text=True).stdout
        assert step11.startswith("11. **KISS feedback**"), step11[:200]
        mode = os.environ.pop("KISS_FEEDBACK", None)                         # the owner's own switch, put back after
        try:
            for value, extra in (("1", step11), (None, ""), ("", ""), ("0", "")):
                if value is not None:
                    os.environ["KISS_FEEDBACK"] = value
                out = io.StringIO()
                with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
                    got = record(f_, "Metrics: fix rounds 0, rechecks 0, headless sessions 0", now=lambda: 1_000_000 + 7200)
                assert out.getvalue() == got + "\n" + extra, (value, out.getvalue()[-300:])
                os.environ.pop("KISS_FEEDBACK", None)
        finally:
            if mode is not None:
                os.environ["KISS_FEEDBACK"] = mode
    # D10, D20, D21: a Code Mode session. Each call inside a REPL script is its own assistant entry (isVirtual, a uuid
    # message id, a repl_ tool id, 0 tokens), copied from a real Code Mode transcript (Claude Code 2.1.333, 1 Dec);
    # the REPL entry carries the tokens. The subagent's meta toolUseId is the virtual Agent entry's id.
    def virtual(mid, tools):
        return {"type": "assistant", "isVirtual": True, "madeBy": "other", "message": {
            "id": mid, "model": "<synthetic>", "role": "assistant", "stop_reason": "stop_sequence", "content": [
                {"type": "tool_use", "id": i, "name": t, "input": c} for i, t, c in tools],
            "usage": {"input_tokens": 0, "output_tokens": 0, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0,
                      "cache_creation": {"ephemeral_1h_input_tokens": 0, "ephemeral_5m_input_tokens": 0}}}}
    R9 = "/x/runs/r9"
    browser = "mcp__plugin_playwright_playwright__browser_"
    with tempfile.TemporaryDirectory() as C:
        os.environ["CLAUDE_CONFIG_DIR"] = C
        S = os.path.join(C, "projects", "-x", "s1")
        put(S + ".jsonl", [said("c0", 1000, 10, 0, 0, tools=[("REPL", {"code": f"await $`python3 -I /h/prompt.py start {R9} W=/w`; await tools.Agent({{}})"})]),
                           virtual("0b1e-1", [("repl_c1", "Bash", {"command": f'python3 -I /h/prompt.py start {R9} W=/w'})]),
                           virtual("0b1e-2", [("repl_a1", "Agent", {"prompt": "go", "subagent_type": "kiss:kiss-reviewer"})]),
                           virtual("0b1e-3", [("repl_a2", "Agent", {"prompt": "go", "subagent_type": "kiss:kiss-implementer"})])])
        code = 'await $`codegraph explore -p /w read`; await $`grep -n "full check" app.py`; await tools.mcp__plugin_playwright_playwright__browser_click({})'
        put(os.path.join(S, "subagents", "agent-v1.jsonl"), [
            user(f"You are the reviewer of {R9}"),
            said("r1", 3000, 20, 1000, 2000, tools=[("REPL", {"code": code}), (browser + "navigate", {"url": "http://127.0.0.1:8000/"})]),
            virtual("5c1a-1", [("repl_b1", "Bash", {"command": "codegraph explore -p /w read"})]),
            virtual("5c1a-2", [("repl_b2", "Bash", {"command": 'grep -n "full check" app.py'})]),
            virtual("5c1a-3", [("repl_b3", browser + "click", {}), ("repl_b4", browser + "snapshot", {})])],
            "kiss:kiss-reviewer", "repl_a1")
        put(os.path.join(S, "subagents", "agent-v2.jsonl"), [user(f"You are the implementer. R = {R9}"),
                                                             said("i1", 1000, 1, 0, 0, tools=[(browser + "click", {})])],
            "kiss:kiss-implementer", "repl_a2")
        got = tokens(R9, index=FAKE)
        # output 1000 + 3000 + 1000; input 10 + 3020 + 1, reads 2000 of 3031 = 66%; the virtual entries add no token; one CodeGraph call, one literal search, the REPL in no
        # class; 3 browser calls of the reviewer (1 direct, 2 inside the script), the implementer's not counted
        assert got == ("Tokens: output 5k (implementer 1k, reviewers 3k, controller 1k), input 3k (66% cache reads), "
                       "1-hour cache writes 0k; reviewer browser calls 3; CodeGraph share (v2) 1.00 (CodeGraph 1, of it seed scripts 0; "
                       "symbol searches 0; code reads 0; apart: literal searches 1, greps after a pipe 0, on docs or data 0, "
                       "counts 0, blocked 0)"), got
        assert call_kinds("REPL", {"code": code}, FAKE) == [], "the REPL wrapper is in no class"
    # D12: a reviewer's Bash call that runs a browser driver counts as a browser call, by script
    R10 = "/x/runs/r10"
    with tempfile.TemporaryDirectory() as C:
        os.environ["CLAUDE_CONFIG_DIR"] = C
        S = os.path.join(C, "projects", "-x", "s1")
        put(S + ".jsonl", [said("c", 1, 1, 0, 0, tools=[("Bash", f"python3 -I /h/prompt.py start {R10} W=/w"), ("Agent", {}), ("Agent", {})])])
        put(os.path.join(S, "subagents", "agent-b1.jsonl"), [user(f"You are the reviewer of {R10}"), said("r", 1, 1, 0, 0, tools=[
            ("Bash", "cd /s/clone && npx playwright screenshot http://127.0.0.1:8000/ /s/shot.png"),
            ("Bash", 'python3 -c "from playwright.sync_api import sync_playwright; print(1)"'),
            ("Bash", "chromium --headless --screenshot=/s/a.png http://127.0.0.1:8000/"),
            ("Bash", "grep -n playwright README.md"), ("Bash", "chromium --version"), (browser + "click", {})])],
            "kiss:kiss-reviewer", "c-1")
        put(os.path.join(S, "subagents", "agent-b2.jsonl"), [user(f"You are the implementer. R = {R10}"), said("i", 1, 1, 0, 0, tools=[
            ("Bash", "npx playwright test")])], "kiss:kiss-implementer", "c-2")
        got = tokens(R10, index=FAKE)
        assert "; reviewer browser calls 4 (3 by script); " in got, got
    # fix round 1, F3 and F4: the launchers' other forms count once each; a driver call that drives no browser does not
    for cmd, want in (('uv run --with playwright python -c "from playwright.sync_api import sync_playwright"', True),
                      ("npx -y playwright@1.48 screenshot x a.png", True), ("pnpm exec playwright screenshot x a.png", True),
                      ("npm exec playwright screenshot x a.png", True), ("pnpm dlx playwright screenshot x a.png", True),
                      ("npx playwright --version", False), ("npx playwright install chromium", False),
                      ("npx playwright install-deps", False), ("python3 -m playwright install chromium", False),
                      ("npx playwright screenshot http://127.0.0.1:8000/ /s/shot.png", True), ("playwright test", True),
                      ('python3 -c "from playwright.sync_api import sync_playwright; print(1)"', True),
                      ("python3 -m playwright codegen x", True), ("npx @playwright/test@1.48 test", True),
                      ("chromium --headless --screenshot=/s/a.png http://127.0.0.1:8000/", True),
                      ("grep -n playwright README.md", False), ("chromium --version", False), ("npm run build", False),
                      ('uv run --with playwright python -c "print(1)"', False)):   # --with's value is no program
        assert drives_browser(cmd) == want, (cmd, want)
    # fix round 2, F12: an interpreter fed a heredoc, or given an absolute path, counts when that script imports a driver
    with tempfile.TemporaryDirectory() as t:
        uses, plain = os.path.join(t, "uses.py"), os.path.join(t, "plain.js")
        for f, body in ((uses, "from playwright.sync_api import sync_playwright\n"), (plain, "console.log(1)\n")):
            with open(f, "w") as fh:
                fh.write(body)
        for cmd, want in (("python3 - <<'EOF'\nfrom playwright.sync_api import sync_playwright\nEOF", True),
                          ("cd /s && node <<EOF\nconst p = require(PW)\nEOF\necho done".replace("PW", "'playwright'"), True),   # PW: F20
                          ("python3 - <<'EOF'\nprint(1)\nEOF", False),
                          ("cat > /x.py <<'EOF'\nfrom playwright.sync_api import sync_playwright\nEOF", False),
                          ("python3 - <<'EOF'\nprint(1)\nEOF\ncat <<'X'\nimport playwright\nX", False),   # each heredoc its own
                          (f"python3 {uses}", True), (f"uv run python -u {uses} --port 1", True), (f"node {plain}", False),
                          (f"python3 {t}/gone.py", False), ("python3 uses.py", False), (f"python3 {t}", False),   # a folder
                          (f"cat {uses}", False), ("python3 -V && cat <<'X'\nimport playwright\nX", False)):
            here = os.getcwd()
            os.chdir(t)                             # "python3 uses.py" names a file that exists, by a relative path
            try:
                assert drives_browser(cmd) == want, (cmd, want)
            finally:
                os.chdir(here)
        # fix round 4, F17: a relative script path is read against the last `cd` before it, else the row's cwd
        os.makedirs(os.path.join(t, "sub"))
        for d, body in ((t, "import playwright\n"), (os.path.join(t, "sub"), "const p = require(PW)\n".replace("PW", "'puppeteer'"))):
            with open(os.path.join(d, "rel.py"), "w") as fh:
                fh.write(body)
        for cmd, cwd, want in (("python3 rel.py", t, True), ("python3 plain.js", t, False), (f"cd {t} && python3 rel.py", "/", True),
                               ("cd sub && python3 rel.py", t, True), ("cd sub && node ../plain.js", t, False),
                               ("python3 rel.py", None, False), ("python3 rel.py", "/", False)):
            assert drives_browser(cmd, cwd) == want, (cmd, cwd, want)
        # fix round 5, F18: a cd inside a subshell holds only up to the word that closes it
        os.makedirs(os.path.join(t, "a"))
        for d, body in ((os.path.join(t, "a"), "from playwright.sync_api import sync_playwright\n"), (t, "print(1)\n")):
            with open(os.path.join(d, "s.py"), "w") as fh:
                fh.write(body)
        for cmd, want in (("(cd a && python3 s.py)", True), ("( cd a && python3 s.py )", True), ("(cd a && true); python3 s.py", False),
                          ("(cd a); python3 a/s.py", True), ("cd a; cd .. && python3 a/s.py", True), ("cd /nope && python3 s.py", False),
                          ("python3 -m pytest s.py", False), ("cd a && python3 s.py", True), ("python3 s.py", False)):
            assert drives_browser(cmd, t) == want, (cmd, want)
        # fix round 7, F20: an import statement counts (a line start or a ";"), a text that names one does not;
        # this file names the import only in strings, so its own selftest is no browser call
        for cmd, want in ((f"python3 {shlex.quote(os.path.abspath(__file__))} --selftest", False),
                          ("python3 -c 'open(\"x\",\"w\").write(\"import playwright\\n\")'", False),
                          ('python3 -c "import asyncio;" " from playwright.async_api import async_playwright"'.replace('" "', ""), True),
                          ('python3 -c "from playwright.sync_api import sync_playwright"', True),
                          ("python3 - <<'EOF'\nwith open('x') as f:\n    from playwright.sync_api import sync_playwright\nEOF", True),
                          ("node -e \"const { chromium } = require(PW)\"".replace("PW", "'playwright'"), True),
                          ("node -e \"import { chromium } from 'playwright'\"", True),
                          ("node -e \"const s = 'import { chromium } from playwright'\"", False)):
            assert drives_browser(cmd) == want, (cmd, want)
        # fix round 3, F14: only a regular file is read; a FIFO or a device is never opened (a child with a bound: no hang)
        fifo = os.path.join(t, "fifo")
        os.mkfifo(fifo)
        for cmd in (f"python3 {fifo}", "python3 /dev/stdin <<'EOF'\nprint(1)\nEOF"):
            code = f"import sys; sys.path.insert(0, {os.path.dirname(os.path.abspath(__file__))!r}); import metrics; print(metrics.drives_browser({cmd!r}))"
            try:
                p = subprocess.run([sys.executable, "-I", "-c", code], capture_output=True, text=True, timeout=10)
            except subprocess.TimeoutExpired:
                raise AssertionError((cmd, "opened, no answer in 10 s"))
            assert p.stdout == "False\n", (cmd, p.stdout, p.stderr)
    # D6: --last. The lines copy the form of a real subagent transcript (Claude Code 2.1.336): each content block of one
    # message on its own line under one message id, a thinking block apart, and the api-request-blob lines it also writes
    with tempfile.TemporaryDirectory() as t:
        def block(mid, *blocks):
            return {"parentUuid": "u0", "isSidechain": True, "agentId": "a1", "type": "assistant", "uuid": "u-" + mid,
                    "timestamp": "2026-12-04T09:00:00.000Z", "message": {"id": mid, "role": "assistant", "content": list(blocks)}}
        text = lambda s: {"type": "text", "text": s}
        call = {"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {"command": "ls"}}
        path = os.path.join(t, "agent-a1.jsonl")

        def last_of(rows, at=path):
            put(path, rows)
            return subprocess.run([sys.executable, "-I", os.path.abspath(__file__), "--last", at], capture_output=True, text=True)
        result = {"type": "user", "message": {"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": "toolu_1", "content": "x"}]}}
        end = 'SECOND PART\n\n```json\n{"findings": []}\n```'
        blob = {"type": "api-request-blob", "agentId": "a1", "message": {"role": "assistant", "content": [text("BLOB")]}}
        head = [user("go"), block("msg_1", text("EARLY")), block("msg_1", call), result,
                block("msg_2", {"type": "thinking", "thinking": "hm"}), block("msg_2", text("FIRST PART"))]
        rows = head + [block("msg_2", text(end)), blob]
        for case in (rows, head + [block("msg_3", text(end))]):               # one message; a report split over two
            p = last_of(case)
            assert p.returncode == 0 and p.stdout == f"FIRST PART\n\n{end}\n", (p.stdout, p.stderr)
        for more in ([block("msg_3", call)], [block("msg_3", call), result], [user("the next round")]):
            p = last_of(rows + more)                                          # it works on, or has a message to answer
            assert p.returncode != 0 and p.stdout == "" and "no finished report" in p.stderr, (more, p.stdout, p.stderr)
        for cut in ([], [block("msg_2", text('```json\n{"findings": ['))], [block("msg_2", text("```json\n{'a'}\n```"))]):
            p = last_of(head + cut)                                           # no block, an open one, no JSON in it
            assert p.returncode != 0 and p.stdout == "" and "no whole json block" in p.stderr, (cut, p.stdout, p.stderr)
        api_error = dict(block("0a1b2c3d-made-up", text("API Error: a made-up error text")), error="made_up_error", isApiErrorMessage=True,
                         apiErrorStatus=400, apiErrorType="invalid_request_error")      # the keys of a real API error line
        api_error["message"]["model"] = "<synthetic>"
        p = last_of(rows + [api_error])                     # fix round 1, F8: an API error is never saved as a review
        assert p.returncode != 0 and p.stdout == "" and "the last assistant message is an API error: " + path in p.stderr, (p.stdout, p.stderr)
        for case, at in (([user("go"), block("msg_3", call)], path), (rows, os.path.join(t, "gone.jsonl")), (rows, t)):
            p = last_of(case, at)                                             # no assistant text, no file, a folder
            assert p.returncode != 0 and p.stdout == "" and at in p.stderr, (at, p.stdout, p.stderr)
    print("metrics selftest ok")


def main(argv):
    if argv[1:] == ["--selftest"]:
        return selftest()
    if argv[1:] in (["--help"], ["-h"]):
        return print(__doc__)
    if len(argv) == 3 and argv[1] == "--last":
        return print(last(argv[2]))
    if len(argv) == 3 and argv[2] == "--context":
        return print(context(argv[1]))
    if len(argv) == 4 and argv[2] == "--record":
        return record(argv[1], argv[3])
    if len(argv) != 2:
        sys.exit(__doc__)
    print(measure(argv[1]))


if __name__ == "__main__":
    main(sys.argv)
