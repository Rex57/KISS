# Commands and interface reference

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 07de6df506d6.

This page lists every way to start a KISS skill, each skill's words and options, each script's command line, the tools of the kiss-mini mod and the messages that the mod's sessions send to each other. What the product does is in [kiss-fsd.md](kiss-fsd.md). Where the parts sit is in [ARCHITECTURE.md](../../ARCHITECTURE.md). Each file and store is in [data.md](data.md), and each environment variable and facts-file line is in [settings.md](settings.md). The rules that must hold are in [SPEC.md](../../SPEC.md).

## 1. Start a skill

The plugin is named `kiss` (confirmed: .claude-plugin/plugin.json:2). In Claude Code a skill starts as `/kiss:<skill>`. The skill files show this form for two skills (confirmed: skills/kiss-system-design/SKILL.md:18, skills/kiss-dream/SKILL.md:12).

A skill with `disable-model-invocation: true` starts only when the user types it. The model cannot pick it.

| Skill | Claude Code form | Who can start it | Mark |
|---|---|---|---|
| kiss-harness | `/kiss:kiss-harness` | The user, or the model on "build ... with the KISS harness" | inferred: its front matter at skills/kiss-harness/SKILL.md:1-5 has no disable-model-invocation line |
| kiss-doctor | `/kiss:kiss-doctor` | User only | confirmed: skills/kiss-doctor/SKILL.md:4 |
| kiss-dream | `/kiss:kiss-dream` | The user, or the model on "tidy up memory" | confirmed: skills/kiss-dream/SKILL.md:3-4 |
| kiss-housekeeping | `/kiss:kiss-housekeeping` | The user, or the model on a docs clean-up request | confirmed: skills/kiss-housekeeping/SKILL.md:3-5 |
| kiss-code-clean | `/kiss:kiss-code-clean` | User only | confirmed: skills/kiss-code-clean/SKILL.md:4 |
| kiss-system-design | `/kiss:kiss-system-design [<name>]` | User only | confirmed: skills/kiss-system-design/SKILL.md:4, skills/kiss-system-design/SKILL.md:18 |
| kiss-docs | `/kiss:kiss-docs [<word>] [<name>]` | User only | confirmed: skills/kiss-docs/SKILL.md:4 |
| kiss-mini | `/kiss-mini <task>` or `/kiss:kiss-mini <task>` | The user, or the model on a side task or a hand-off | confirmed: mods/kiss-mini/register.tsx:1086 |

On Claude Code with the mod, the mod answers the kiss-mini command, because Claude Code refuses to register the same name twice (confirmed: mods/kiss-mini/register.tsx:1085-1086). The short form `/kiss-mini` is the skill's own command (inferred: the comment at mods/kiss-mini/register.tsx:1085).

The other three agents have a form of their own. No skill text, manifest or script holds these forms.

| Agent | Form | Mark |
|---|---|---|
| Codex | `$kiss:<skill>`, or pick the skill in `/skills`. Options follow it: `$kiss:kiss-docs fsd <name>`, `$kiss:kiss-mini <task>` | not confirmed: from the install tests of a release |
| Gemini CLI | Say it, and the model starts the skill (`/skills list` shows it): "build … with the KISS harness", "kiss doctor", "tidy up memory", "clean up the docs", "kiss code clean", "kiss system design", "kiss docs <word> <name>", "mini task: <task>" | not confirmed: no install outside a container was tested |
| Antigravity | `/<skill>`, with the same options: `/kiss-harness`, `/kiss-docs [<word>] [<name>]`, `/kiss-mini <task>` | not confirmed: this install was never tested |

## 2. Words and options of each skill

### kiss-docs

| Word | Job | Mark |
|---|---|---|
| `brief <name>` | Write the brief (PRD) | confirmed: skills/kiss-docs/SKILL.md:19 |
| `fsd <name>` | Write the functional specification, or fold a built change into the living FSD | confirmed: skills/kiss-docs/SKILL.md:20 |
| `design <name>` | Write the design doc (RFC) | confirmed: skills/kiss-docs/SKILL.md:21 |
| `all <name>` | Brief, then fsd, then design; the owner approves each page before the next | confirmed: skills/kiss-docs/SKILL.md:22 |
| `back-fill` | Write the FSD of an existing product and its missing knowledge pages | confirmed: skills/kiss-docs/SKILL.md:23 |
| `pdf <name>` | Make a PDF copy of that page in `docs/pdf/<kind>/` | confirmed: skills/kiss-docs/SKILL.md:24 |
| no word | Find the document from the request; when the request names none, do `all` | confirmed: skills/kiss-docs/SKILL.md:26-27 |

The skill asks for `<name>` when the request gives none (confirmed: skills/kiss-docs/SKILL.md:127). A name is lower case with hyphens (confirmed: skills/kiss-docs/SKILL.md:12). The skill never overwrites a page that exists without asking (confirmed: skills/kiss-docs/SKILL.md:52). The kiss-harness close and kiss-housekeeping run the `fsd` job after the owner's yes, so the owner types no second command (confirmed: skills/kiss-docs/SKILL.md:12-13).

### kiss-mini

The argument hint of the skill is `[--now] <task> [--base <branch>] | ask <question> | watch pr <n> | watch run <id> | watch <test command> | stop <id> | status` (confirmed: skills/kiss-mini/SKILL.md:4).

| Form | What it does | Mark |
|---|---|---|
| `/kiss-mini <task>` | A code task (kind bug when it reports a failure) on its own branch `mini/<id>` | confirmed: skills/kiss-mini/SKILL.md:35-36 |
| `--base <branch>` | The task's base branch. Default: the current branch of the checkout | confirmed: mods/kiss-mini/register.tsx:1109-1113 |
| `--now` | The owner orders the task outright: the brief says `Checks: skip (owner)`. Without it: `Checks: run` | confirmed: skills/kiss-mini/SKILL.md:43-44 |
| `ask <question>` | A question task: no file and no git state changes. The worker runs only the git commands that read: `status`, `log`, `diff`, `show`, `rev-parse`, `rev-list`, `ls-files`, `cat-file`, `blame`, `grep`, `merge-base`, `describe` | confirmed: skills/kiss-mini/SKILL.md:37, skills/kiss-mini/references/handoff.md:103-105, mods/kiss-mini/register.tsx:189-191 |
| `watch pr <n>`, `watch run <id>`, `watch <test command>` | A watch task. A word other than `pr` or `run` makes the rest a test command | confirmed: mods/kiss-mini/register.tsx:491-494 |
| `stop <id>` | Ask the host to stop that task; the task ends `failed` and keeps its worktree | confirmed: skills/kiss-mini/SKILL.md:40-42 |
| `status` | One line per task: `<id> <kind> <state>: <title>`, then `- <report>` when there is one | confirmed: mods/kiss-mini/register.tsx:1120-1121 |
| no argument | Open the kiss-mini pane (mod only) | confirmed: mods/kiss-mini/register.tsx:1091-1094 |

The mod reads `--now` in any place of the arguments (confirmed: mods/kiss-mini/register.tsx:1088-1090). It answers with these texts when the call is wrong.

| Case | Text | Mark |
|---|---|---|
| `stop` with an unknown id | `kiss-mini: no task <id>. /kiss-mini status lists them.` | confirmed: mods/kiss-mini/register.tsx:1101 |
| `stop` with a known id | `kiss-mini <id>: stop asked (sent)`, or (started a new host) | confirmed: mods/kiss-mini/register.tsx:1102, mods/kiss-mini/register.tsx:860, 869 |
| `watch` with no target | `kiss-mini: watch pr <number or url>, watch run <id or url>, or watch <test command>.` | confirmed: mods/kiss-mini/register.tsx:1106 |
| A code task in no branch | `kiss-mini: <cwd> is on no branch (or in no repository): name one with --base <branch>.` | confirmed: mods/kiss-mini/register.tsx:1112 |
| No title | `kiss-mini: say what to do: /kiss-mini <task>, /kiss-mini ask <question>.` | confirmed: mods/kiss-mini/register.tsx:1115 |
| A task started | `kiss-mini <id>: <kind> started (<how>).`, or `failed: could not start a host: <reason> (kiss-mini task <id>)` | confirmed: mods/kiss-mini/register.tsx:1118, mods/kiss-mini/register.tsx:873-876 |

The pane has four delivery buttons: Merge into the base, Push, Draft PR and Discard. Only the owner's press runs them (confirmed: mods/kiss-mini/register.tsx:888, 898).

An agent with no mod runs the steps of the skill in place of the mod (confirmed: skills/kiss-mini/SKILL.md:14-18).

### kiss-doctor

| Form | What it does | Mark |
|---|---|---|
| `kiss-doctor` | Check each agent whose CLI is on PATH | confirmed: skills/kiss-doctor/scripts/doctor.py:5, skills/kiss-doctor/scripts/doctor.py:1802 |
| `kiss-doctor <agent> ...` | Check only the named agents: `claude`, `codex`, `gemini`, `antigravity` | confirmed: skills/kiss-doctor/scripts/doctor.py:27, skills/kiss-doctor/scripts/doctor.py:1803-1805 |
| `kiss-doctor setup [<agent> ...]` | Print the numbered plan of what is missing. It installs nothing | confirmed: skills/kiss-doctor/SKILL.md:19-23, skills/kiss-doctor/scripts/doctor.py:9-10 |
| `setup ... --apply <answer> --plan <id>` | Run the plan items named by the answer (`all`, `none` or numbers such as `1,3`). The skill runs it only after the owner's answer | confirmed: skills/kiss-doctor/SKILL.md:24-32, skills/kiss-doctor/scripts/doctor.py:803-813 |
| `kiss-doctor feedback on` or `feedback off` | Switch the feedback mode for the agent that runs the skill. Claude Code: writes `env.KISS_FEEDBACK` ("1" or "0") in the user settings, after a backup. Other agents: prints what to add by hand | confirmed: skills/kiss-doctor/SKILL.md:13-17, skills/kiss-doctor/scripts/doctor.py:475-493 |

### Other skills

| Skill | Words and options | Mark |
|---|---|---|
| kiss-system-design | `<name>` continues a design in a new session. The design name is lower case with hyphens | confirmed: skills/kiss-system-design/SKILL.md:14-19 |
| kiss-harness | No word. The user names the feature or the list of changes in the request | (inferred: the description at skills/kiss-harness/SKILL.md:3 holds no argument form) |
| kiss-dream | No word. The user's "tidy up memory", or the skill's name, is the go for the whole flow. Other words get the plan first | confirmed: skills/kiss-dream/SKILL.md:12-13 |
| kiss-housekeeping | No word. The run is picked from the request: First run, Upkeep or One page | confirmed: skills/kiss-housekeeping/SKILL.md:11-14 |
| kiss-code-clean | No word. The scope is the repo, or the folder the owner names | confirmed: skills/kiss-code-clean/SKILL.md:10-12 |

## 3. Scripts

Every script runs as `python3 -I <path> ...` and uses the standard library only. Each script takes `--selftest` as its one argument and runs its own checks. A wrong call prints the script's docstring on stderr and exits 1 (inferred: each `main` calls sys.exit with the docstring, for example skills/kiss-docs/scripts/cite.py:248-249). A script of kiss-harness prints its usage and exits 0 with `--help` or `-h` (confirmed: skills/kiss-harness/scripts/prompt.py:474-475).

### kiss-harness (skills/kiss-harness/scripts/)

| Script and forms | Prints | Exit codes | Mark |
|---|---|---|---|
| `callcheck.py [-p W] --cached` or `<base>..<head>` | The cgcallers block of each removed, renamed or re-signed name, then a count line. A test helper that is gone gives one line with a number in place of more than 20 lines in other files, but not a function in Python or JS/TS | 0. 1 on a wrong form | confirmed: skills/kiss-harness/scripts/callcheck.py:4-18, skills/kiss-harness/scripts/callcheck.py:174-196, skills/kiss-harness/scripts/callcheck.py:737-749 |
| `cgcallers.py NAME [-p W] [-f FILE] [--all]` | One block per definition of NAME: the definition, its caller lines marked `[both]`, `[grep only]`, `[cg only]`, `[cg guess]` or `[lsp]`, and a count line | 0. 1 when W has no index of its own (a refusal). 2 with no NAME (argparse) | confirmed: skills/kiss-harness/scripts/cgcallers.py:4-27, skills/kiss-harness/scripts/cgcallers.py:386-407, skills/kiss-harness/scripts/cgcallers.py:782-783 |
| `heavy.py run [--facts FILE] -- COMMAND...` | The command's own output. On stderr, one line for a wait and one for the start | The command's own code. 127 when the command cannot start. 128 plus the signal's number when a signal ended it | (confirmed: skills/kiss-harness/scripts/heavy.py:4-8, skills/kiss-harness/scripts/heavy.py:187-194, skills/kiss-harness/scripts/heavy.py:205-227) |
| `heavy.py hold [--facts FILE] [--for S]` | The ID of a place for a check that is no command, such as the browser; `0` when this computer has no queue | 0 | (confirmed: skills/kiss-harness/scripts/heavy.py:9-11, skills/kiss-harness/scripts/heavy.py:230-251) |
| `heavy.py end ID` | One line on stderr | 0, also when the place has already ended | (confirmed: skills/kiss-harness/scripts/heavy.py:12, skills/kiss-harness/scripts/heavy.py:254-270) |
| `metrics.py R` | One line: the token part of the metrics line | 0. 1 with no transcripts and no `calls.jsonl` | confirmed: skills/kiss-harness/scripts/metrics.py:4-5, skills/kiss-harness/scripts/metrics.py:607-619 |
| `metrics.py R --context` | One line per subagent: role, id, context now; marked from 90% of the bound; `replaced` for an implementer after which a newer one started | 0 | confirmed: skills/kiss-harness/scripts/metrics.py:6-9, skills/kiss-harness/scripts/metrics.py:635-652, skills/kiss-harness/scripts/metrics.py:1400-1401 |
| `metrics.py R --record "<line>"` | The full metrics line. Writes `metrics.md` (one line per run) and `R/calls.jsonl` | 0. 1 when no passed full check stands at the HEAD of W (a refusal) | confirmed: skills/kiss-harness/scripts/metrics.py:9-20, skills/kiss-harness/scripts/metrics.py:742-766 |
| `metrics.py --last <transcript>` | A subagent's whole last report: each text after its last tool call | 0. 1 when the report is not finished, has no whole JSON block or is an API error (a refusal) | confirmed: skills/kiss-harness/scripts/metrics.py:21-22, skills/kiss-harness/scripts/metrics.py:778-813, skills/kiss-harness/scripts/metrics.py:1398-1399 |
| `prompt.py start R KEY=VALUE ...` | Writes `R/run.json`; prints `wrote <path>: <keys>, VERSION <v>` and a WARN for each facts line the run needs and lacks | 0. 1 on a bad value, when MAIN has a CodeGraph index and W or W2 has none of its own, or on a damaged `run.json`: each command of `prompt.py` that reads it, and `tickets.py continue`, names the file and leaves it as it is | confirmed: skills/kiss-harness/scripts/prompt.py:71-86, skills/kiss-harness/scripts/prompt.py:4-7, skills/kiss-harness/scripts/prompt.py:23-28, skills/kiss-harness/scripts/prompt.py:223-239 |
| `prompt.py <step> R [KEY=VALUE ...]`, step one of `implementer`, `reviewer`, `severity`, `fix`, `recheck`. With two implementers, `LANE=1` or `LANE=2` names one | One filled prompt. With `LANE=`, the implementer's prompt ends with its first tickets | 0. 1 on a missing value, on an empty list or report file, with no `LANE=` where the plan has two implementers, or when that implementer has nothing to build yet | (confirmed: skills/kiss-harness/scripts/prompt.py:8, skills/kiss-harness/scripts/prompt.py:23-28, skills/kiss-harness/scripts/prompt.py:54, skills/kiss-harness/scripts/prompt.py:294-314, skills/kiss-harness/scripts/prompt.py:443-468, skills/kiss-harness/scripts/prompt.py:486-493) |
| `prompt.py handoff R [ROLE=...] ROUND=<n> ...` | A new agent's prompt for fix round n | 0. 1 on a wrong form | confirmed: skills/kiss-harness/scripts/prompt.py:9-18, skills/kiss-harness/scripts/prompt.py:476-477 |
| `prompt.py wait R <seconds>` | Records one owner wait | 0. 1 on a bad number | confirmed: skills/kiss-harness/scripts/prompt.py:19, skills/kiss-harness/scripts/prompt.py:478-479 |
| `prompt.py budget R <seconds>` | `recorded a budget of <n>s in <path>` | 0. 1 before `start` or on a bad number | confirmed: skills/kiss-harness/scripts/prompt.py:20, skills/kiss-harness/scripts/prompt.py:269-275 |
| `proof.py R <sha>` | `Remote proof at <sha>: <result>`, and the same line in `R/decisions.md` | 0 pass. 1 fail, also `fail: the command pushed this commit to <branch or tag>, which no yes covers`. 3 could not run, also when origin does not list its branches after the command. 2 refused, the command did not run, also when origin does not list them before it, or after two "could not run" in a row | confirmed: skills/kiss-harness/scripts/proof.py:4-23, skills/kiss-harness/scripts/proof.py:257-259, skills/kiss-harness/scripts/proof.py:315-350 |
| `proof.py R --yes` | Records the owner's yes to this run's pushes for the repo that origin names | 0. 2 when refused | confirmed: skills/kiss-harness/scripts/proof.py:19, skills/kiss-harness/scripts/proof.py:284-291 |
| `tickets.py check RUN` | WARN lines, then `ok: <n> tickets, <p> pass`; or the problems | 0 on no problem (a WARN does not fail). 1 on a problem | confirmed: skills/kiss-harness/scripts/tickets.py:4-7, skills/kiss-harness/scripts/tickets.py:898-905 |
| `tickets.py freeze RUN` | `frozen: <n> tickets`; copies `tickets.json` to `tickets.orig.json` | 0. 1 when `check` finds a problem (an assert) | confirmed: skills/kiss-harness/scripts/tickets.py:8, skills/kiss-harness/scripts/tickets.py:906-910 |
| `tickets.py open RUN` | The open tickets, one `<id> TAB <title>` per line | 0 | confirmed: skills/kiss-harness/scripts/tickets.py:9, skills/kiss-harness/scripts/tickets.py:911-912 |
| `tickets.py plan RUN [--one]` | One or two implementers, the minutes that a second one saves, each one's tickets, and each ticket that waits for a merge. Then a WARN for each line that the facts file lacks, and the offer of a remote proof, or why there is none. Writes `RUN/lanes.json` | 0. 1 when `check` finds a problem (an assert), or on a wrong word | (confirmed: skills/kiss-harness/scripts/tickets.py:10-13, skills/kiss-harness/scripts/tickets.py:162-207, skills/kiss-harness/scripts/tickets.py:221-257, skills/kiss-harness/scripts/tickets.py:913-920) |
| `tickets.py pass RUN ID [W]` | `<id> passes`. Sets `passes` in `tickets.json`; with W, it also records the commit in `RUN/marks.json` | 0. 1 on an id that is no ticket, on a W whose commit it cannot read, or with no W where the plan has two implementers | (confirmed: skills/kiss-harness/scripts/tickets.py:18-19, skills/kiss-harness/scripts/tickets.py:288-308) |
| `tickets.py merge RUN N` | `merged <branch> into <branch>`, or `nothing new in <branch>`; on a conflict, the text for implementer N | 0. 3 on a conflict. 1 when it refuses (the wrong branch, a worktree that is not clean) or git fails. With 1 and 3 the worktree is as it was | (confirmed: skills/kiss-harness/scripts/tickets.py:14-17, skills/kiss-harness/scripts/tickets.py:333-372) |
| `tickets.py continue RUN [ELAPSED=<s>] [BUDGET=<s>] [--review ID]... [--lane N]` | The controller's message, or nothing when all tickets pass or each open one waits | 0. 1 on a wrong word or a value that is not a whole number; 1 on an id that is no ticket; 1 with no `--lane` where the plan has two implementers | (confirmed: skills/kiss-harness/scripts/tickets.py:20-27, skills/kiss-harness/scripts/tickets.py:375-415, skills/kiss-harness/scripts/tickets.py:929-958) |

### kiss-doctor (skills/kiss-doctor/scripts/)

| Script and forms | Prints | Exit codes | Mark |
|---|---|---|---|
| `doctor.py [AGENT ...]` | One line per check: OK, INFO, WARN or FAIL, the agent, the check and, for a WARN or FAIL, the README section with the fix; then `<n> FAIL, <n> WARN, <n> INFO, <n> OK (<agents>)` | 0. 1 when a line is FAIL. 1 with an unknown agent or no agent on PATH | confirmed: skills/kiss-doctor/scripts/doctor.py:5, skills/kiss-doctor/scripts/doctor.py:17-18, skills/kiss-doctor/scripts/doctor.py:1802-1808, skills/kiss-doctor/scripts/doctor.py:1821-1823 |
| `doctor.py feedback on` or `off <agent>` | What changed or what to add by hand, and a line that says a new session is needed | 0. 1 on a wrong form or a settings file it cannot write | confirmed: skills/kiss-doctor/scripts/doctor.py:1786-1794 |
| `doctor.py setup [AGENT ...]` | The numbered plan, with a plan id; installs nothing | 0 when the plan has no failure. 1 otherwise | confirmed: skills/kiss-doctor/scripts/doctor.py:9-10, skills/kiss-doctor/scripts/doctor.py:1796-1801 |
| `doctor.py setup [AGENT ...] --apply <answer> --plan <id>` | Runs the chosen items one at a time and stops at the first failure; then the checks again and the steps by hand | 0 when all ran. 1 on a failure, a changed plan or an agent not on PATH | confirmed: skills/kiss-doctor/scripts/doctor.py:11-14, skills/kiss-doctor/scripts/doctor.py:803-813, skills/kiss-doctor/scripts/doctor.py:1801 |

### kiss-docs and kiss-code-clean

| Script and forms | Prints | Exit codes | Mark |
|---|---|---|---|
| `cite.py REPO PAGE ...` (a relative PAGE is read from REPO) | One line per bad citation, then `citations <n>, bad <n>` | 0 all good. 1 a bad citation or a page with citations and no `Commit:` line. 2 a page that does not exist or a repo that is not a git repo | confirmed: skills/kiss-docs/scripts/cite.py:3-4, 6, 10-16, skills/kiss-docs/scripts/cite.py:141-163, skills/kiss-docs/scripts/cite.py:245-254 |
| `cite.py --move OLD NEW REPO PAGE ...` | Writes into each page the line numbers at commit NEW of each citation whose lines have the same text at OLD and NEW. Prints one line per citation that it left, with the reason, then `moved <n>, left <n>`. It never changes the `Commit:` line. Run it once: a second run moves the numbers again | 0 every citation has its line. 1 some were left. 2 as above, or on a commit that the repo does not have; then nothing is written | confirmed: skills/kiss-docs/scripts/cite.py:7, 18-22, skills/kiss-docs/scripts/cite.py:102-138 |
| `rank.py ROWS.json OUT.md` | The ranked table (also written to OUT.md) | 0. 2 on an unknown kind or strength, or when OUT.md exists. 1 on a wrong call | confirmed: skills/kiss-code-clean/scripts/rank.py:4-10, skills/kiss-code-clean/scripts/rank.py:20-23, skills/kiss-code-clean/scripts/rank.py:66-79 |

### kiss-dream (skills/kiss-dream/scripts/)

| Script and forms | Prints | Exit codes | Mark |
|---|---|---|---|
| `check_memory.py MEMDIR` | `FAIL <file>: <why>` and `warn <file>: <why>` lines, then `memory gate: <dir>; <n> failures, <n> warnings` | 0. 1 on a FAIL line, or on a wrong call | confirmed: skills/kiss-dream/scripts/check_memory.py:4-12, skills/kiss-dream/scripts/check_memory.py:90-97, skills/kiss-dream/scripts/check_memory.py:142-147 |
| `guard.py start MEMDIR` | The private scratch folder (`~/.cache/kiss-dream/<project>@<time>/`, with `first/`, `expected/`, `drafts/`) | 0. 3 and the report table plus `LOCK-HELD` when the lock is held; nothing is copied | confirmed: skills/kiss-dream/scripts/guard.py:4-5, skills/kiss-dream/scripts/guard.py:44-57, skills/kiss-dream/scripts/guard.py:325-331 |
| `guard.py where MEMDIR` | The newest scratch folder of MEMDIR | 0. 1 with no scratch folder | confirmed: skills/kiss-dream/scripts/guard.py:6, skills/kiss-dream/scripts/guard.py:33-37 |
| `guard.py write MEMDIR FILE ...` | `WRITTEN: <files>`, and `DIFFERS from its draft: <file>` per file that differs | 0. 2 no draft. 3 lock held. 4 `CHANGED: <files>`. 5 a written file differs from its draft | confirmed: skills/kiss-dream/scripts/guard.py:7, skills/kiss-dream/scripts/guard.py:98-118 |
| `guard.py move MEMDIR TRASH FILE ...` | `WRITTEN: moved <files> to <trash>` | 0. 2 a name that is no note. 3 lock held. 4 changed | confirmed: skills/kiss-dream/scripts/guard.py:8, skills/kiss-dream/scripts/guard.py:121-134 |
| `guard.py again MEMDIR` | `new copy <path>; changed since the last copy: <files>` | 0 | confirmed: skills/kiss-dream/scripts/guard.py:9, skills/kiss-dream/scripts/guard.py:167-176 |
| `guard.py finish MEMDIR TRASH` | `scratch folder moved to <path>` | 0 | confirmed: skills/kiss-dream/scripts/guard.py:10, skills/kiss-dream/scripts/guard.py:179-183 |
| `guard.py unrecorded REPO` | Each run folder of `REPO/.kiss/runs/` with a `run.json`, no `calls.jsonl` and no line in `metrics.md`; nothing when there is none | 0. 1 when the runs folder cannot be read | confirmed: skills/kiss-dream/scripts/guard.py:11-12, skills/kiss-dream/scripts/guard.py:137-164 |

Before a write or a move, the guard checks the lock and that MEMDIR still equals `expected/` (confirmed: skills/kiss-dream/scripts/guard.py:98-107). A MEMDIR that is not a folder exits 1 with `not a folder: <path>` (confirmed: skills/kiss-dream/scripts/guard.py:318-319).

### kiss-housekeeping (skills/kiss-housekeeping/scripts/)

| Script and forms | Prints | Exit codes | Mark |
|---|---|---|---|
| `check_docs.py [repo]` (default: the current folder) | `FAIL <check> <page>: <why>` and `warn <check> <page>: <why>` lines, then `docs gate: <n> pages (<kinds>); <n> failures, <n> warnings` | 0. 1 on a FAIL line, or on an option that starts with a dash | confirmed: skills/kiss-housekeeping/scripts/check_docs.py:4-5, skills/kiss-housekeeping/scripts/check_docs.py:245-254, skills/kiss-housekeeping/scripts/check_docs.py:364-370 |
| `check_docs.py --selftest [--no-copy]` | `check_docs selftest ok: ...` | 0. 1 on a failed check | confirmed: skills/kiss-housekeeping/scripts/check_docs.py:365-366 |
| `inventory.py <repo> [--old NAME=REGEX ...]` | One JSON row per tracked Markdown file on stdout; the counts with their denominators on stderr | 0. 1 on no repo or an option first | confirmed: skills/kiss-housekeeping/scripts/inventory.py:4-10, skills/kiss-housekeeping/scripts/inventory.py:114-124 |
| `move_docs.py <repo> <moves.tsv>` | A dry run: `would mv <old> -> <new>` per move, then `dry run: <n> moves; --apply to make them` | 0. 1 on a line that is not `old TAB new` | confirmed: skills/kiss-housekeeping/scripts/move_docs.py:4-8, skills/kiss-housekeeping/scripts/move_docs.py:33-35, skills/kiss-housekeeping/scripts/move_docs.py:117-121 |
| `move_docs.py <repo> <moves.tsv> --apply` | `mv <old> -> <new>`, `repathed <file>`, `<n> moves, <n> files rewritten`, then each path user to check by hand | 0 | confirmed: skills/kiss-housekeeping/scripts/move_docs.py:8-17, skills/kiss-housekeeping/scripts/move_docs.py:122-165 |

### Feedback step, upstream check and this repo's own tools

| Script and forms | Prints | Exit codes | Mark |
|---|---|---|---|
| `rules/feedback.py STEP SKILL` | The skill's feedback step when `KISS_FEEDBACK` is `1`; nothing for any other value | 0. 1 on a wrong call | confirmed: rules/feedback.py:4-5, rules/feedback.py:20-28, rules/feedback.py:54-60 |
| `.claude/skills/kiss-check-update/scripts/check_update.py` | One line per source: a finding, or "same" | 0 no change. 1 on any change. 2 when gh, npm or claude fails | confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:4-5, .claude/skills/kiss-check-update/scripts/check_update.py:32-35, .claude/skills/kiss-check-update/scripts/check_update.py:247-251 |
| `check_update.py --update NAME ...` | `updated: <names>`; writes the current upstream into the record | 0. 1 with no name (the usage line) | confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:6-7, .claude/skills/kiss-check-update/scripts/check_update.py:261-267 |
| `tools/leak_scan.py [repo [range]]` (default: this folder and `origin/main..HEAD`) | One line per finding with the commit and the place, or how many commits it read and `nothing found` | 0 nothing found. 1 found. 2 refused, with the reason: no word list, a bad pattern, an unknown range, no repository | confirmed: tools/leak_scan.py:4-9, 110-124 |
| `tools/run_tests.py [FILE...]` (default: every test) | A `FAIL <test> (<why>)` line with the last lines of each failed test, then `tests: <n> passed in <s> s` or `tests: <k> of <n> failed in <s> s`; with files, also each file that no test covers | 0 all passed. 1 on a failed test, on one that runs past 10 minutes, on an unknown option, or when git gives no file list | confirmed: tools/run_tests.py:2-13, 59-110 |
| `bench/bench.py check, run, review, grade, recheck, report, publish, clean` | The benchmark; its usage text names each form. `run` and `review` start paid sessions | 0. 1 on a wrong call or a wrong name, on a lab inside a git repo, on a run that did not start (the live ones end first), on a refused `publish` (a path, a private word, or no word list), or on a grader that `check` finds wrong | confirmed: bench/bench.py:3-15, 94-105, 170-179, 195-202, 422-462, 480-500, 609-613 |
| `check_update.py --record FILE ...` | The same, with another record (for a test) | as above | confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:8, .claude/skills/kiss-check-update/scripts/check_update.py:258-260 |

The check_update script lives in the owner's own skill folder of this repo (confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:1). Whether the plugin ships it (not confirmed: only README line 41 says that it does not).

## 4. MCP tools of the kiss-mini mod

The mod registers its tools in the `kiss` MCP namespace, so their full names start with `mcp__kiss__` (confirmed: mods/kiss-mini/register.tsx:1126, mods/kiss-mini/register.tsx:1153). The mod runs on Claude Code only (inferred: only .claude-plugin/plugin.json:19-22 lists its hooks file). Every session gets `handoff`. Only the host session gets `progress` (confirmed: mods/kiss-mini/register.tsx:1038-1066). The host is the session whose `KISS_MINI_HOST` is `1` (confirmed: mods/kiss-mini/register.tsx:34).

### handoff

Hand a side task to a background worker. It records the task and wakes the host, as `/kiss-mini` does (confirmed: mods/kiss-mini/register.tsx:1125-1126).

| Parameter | Type | Meaning | Mark |
|---|---|---|---|
| `kind` | `code`, `bug`, `question` or `watch`. Required | The kind of task | confirmed: mods/kiss-mini/register.tsx:1049, mods/kiss-mini/register.tsx:1056 |
| `title` | string. Required | The task's title | confirmed: mods/kiss-mini/register.tsx:1051, mods/kiss-mini/register.tsx:1056 |
| `brief` | string, at most 1500 characters. Required by the schema | The lines from `Summary:` on; the mod writes the task id, Kind, Checkout, Task folder, Return and Rules lines itself | confirmed: mods/kiss-mini/register.tsx:88, mods/kiss-mini/register.tsx:1043, mods/kiss-mini/register.tsx:1052 |
| `target` | string | Watch only: `pr <n>`, `run <id>` or a test command | confirmed: mods/kiss-mini/register.tsx:1050 |
| `base` | string | The branch a code or bug task starts from. Default: the current branch of the session's folder | confirmed: mods/kiss-mini/register.tsx:1143 |
| `return` | boolean | `true` sends the task's report back to the calling session as one message | confirmed: mods/kiss-mini/register.tsx:1045, mods/kiss-mini/register.tsx:1141 |

A watch ignores `brief` (inferred: the watch branch at mods/kiss-mini/register.tsx:1128-1136 never reads it).

| Answer | When | Mark |
|---|---|---|
| `kiss-mini task <id> (<kind>) started (<how>).` and, when `return` is true, `Its report comes back to this session as one message.` | A code, bug or question task started. `<how>` is `sent` or `started a new host` | confirmed: mods/kiss-mini/register.tsx:1149, mods/kiss-mini/register.tsx:860, mods/kiss-mini/register.tsx:869 |
| `kiss-mini task <id> (watch) started (<how>).` and, when `return` is true, `Its end comes back to this session as one message.` | A watch started | confirmed: mods/kiss-mini/register.tsx:1135 |
| `failed: could not start a host: <reason> (kiss-mini task <id>)` | No host takes the task. The task ends `failed` | confirmed: mods/kiss-mini/register.tsx:89, mods/kiss-mini/register.tsx:873-886 |
| `kiss-mini: a watch needs a target: pr <n>, run <id>, or a test command.` | A watch with no target | confirmed: mods/kiss-mini/register.tsx:1130 |
| `kiss-mini: kind (code, bug, question or watch), title and brief are needed.` | A wrong kind, or no title or brief | confirmed: mods/kiss-mini/register.tsx:1137 |
| `kiss-mini: the brief has <n> characters; at most 1500.` | A brief that is too long | confirmed: mods/kiss-mini/register.tsx:1138 |
| `kiss-mini: <cwd> is on no branch: give a base.` | A code or bug task in a folder with no branch and no `base` | confirmed: mods/kiss-mini/register.tsx:1144 |

### progress

A worker reports its plan's step as it starts it. Only the host registers it.

| Parameter | Type | Meaning | Mark |
|---|---|---|---|
| `step` | number. Required | The step, counted from 1 | confirmed: mods/kiss-mini/register.tsx:1063-1064 |
| `total` | number. Required | The number of steps | confirmed: mods/kiss-mini/register.tsx:1063-1064 |

The mod finds the task by the calling worker's agent id. It answers `step <n> of <m> noted`, or `kiss-mini: no task runs in this loop.` when no task has that agent id (confirmed: mods/kiss-mini/register.tsx:1153-1158).

## 5. Messages between sessions

The sessions of the mod talk through `session.send`. The text of a task message starts with `KISS-MINI`. The host reads such a message in code, so its own model makes no turn for it (confirmed: mods/kiss-mini/register.tsx:1207-1210, mods/kiss-mini/register.tsx:1226). The host's model stays idle and drops each prompt that is not the person's own (confirmed: mods/kiss-mini/register.tsx:1285-1288).

A sender wakes the host with one message. When the stored host has no beat in the last 3 minutes, or does not take the message, the mod starts a new host with `claude --bg --name kiss-mini --model haiku` and the environment `KISS_MINI_HOST=1` (confirmed: mods/kiss-mini/register.tsx:856-869, mods/kiss-mini/register.tsx:90).

### To the host

| Text | Sent when | What the host does | Mark |
|---|---|---|---|
| `KISS-MINI task <id>` | A task is recorded | Starts the task | confirmed: mods/kiss-mini/register.tsx:880, mods/kiss-mini/register.tsx:1214-1217 |
| `KISS-MINI stop <id> <key>` | `/kiss-mini stop <id>` | Stops the task, when the key is the task's own | confirmed: mods/kiss-mini/register.tsx:1102, mods/kiss-mini/register.tsx:1218 |
| `KISS-MINI answer <id> <key>`, then the answer on the next lines | The owner sends an answer in the pane | Sends the answer to the waiting worker. A permission wait takes no answer here | confirmed: mods/kiss-mini/register.tsx:1323, mods/kiss-mini/register.tsx:1219-1225 |

The key is a random value that only the mod reads from its ledger, so no model can write a valid stop or answer (confirmed: mods/kiss-mini/register.tsx:1212-1213).

### To a worker

| Text | Sent when | Mark |
|---|---|---|
| `The owner answers your question: <text>` | The host gets an answer | confirmed: mods/kiss-mini/register.tsx:1223 |
| `Your report says <state>, but:`, the missing items, then `Commit every change on your branch, run each check and write it with its result in the Tests line, then send the whole report again.` | A code report says ready or done, but checks are not shown or changes are not committed. Sent once per task | confirmed: mods/kiss-mini/register.tsx:639-644 |

### To the session that sent the task

These messages go out only when the task has `return: true` (confirmed: mods/kiss-mini/register.tsx:650, mods/kiss-mini/register.tsx:557).

| Message | Sent when | Mark |
|---|---|---|
| The report message (lines below) | A worker's report ends the task | confirmed: mods/kiss-mini/register.tsx:650 |
| The report message with `State: waiting for you` and an `Answer:` line | A worker asks for a permission, or waits for the owner | confirmed: mods/kiss-mini/register.tsx:587, mods/kiss-mini/register.tsx:441 |
| The report message after a stop, with `Last stage:`, `Branch:`, `Uncommitted:` and `Worktree:` lines | The task is stopped | confirmed: mods/kiss-mini/register.tsx:554-558, mods/kiss-mini/register.tsx:537-544 |
| `late report, after its stop: <summary>`, then the report message | A worker reports after its stop | confirmed: mods/kiss-mini/register.tsx:564-572 |
| The report message with the watch's last status as the summary | A watch ends | confirmed: mods/kiss-mini/register.tsx:740-742 |
| `kiss-mini <id>: merged into <base>; branch <branch> at <sha>` (a longer text when the branch is deleted, or when the worktree is removed or kept, with the reason and the folder) | The host sees that a ready branch is in its base | confirmed: mods/kiss-mini/register.tsx:709-714 |

The report message has these lines, in this order (confirmed: mods/kiss-mini/register.tsx:435-448).

| Line | Content |
|---|---|
| First | `kiss-mini task <id> (<kind>): <title cut to 120 characters>` |
| `State:` | `ready`, `done`, `failed` or `waiting for you` |
| `Answer:` | Only in a waiting task: a permission is answered in the host session with `claude attach <id>`; any other question is answered in the pane. No agent can answer a worker |
| `Summary:` | The summary, cut to 600 characters |
| `Branch:` | The branch with its commit count, or `none` |
| `Tests:` | The report's Tests items, or `not reported` |
| `Full log:` | The path of `report.md` in the task folder |

The States a report may carry are `ready`, `done`, `failed` and `waiting for you`. A report with no State line is `failed`, except a question, which is `done` (confirmed: mods/kiss-mini/register.tsx:78, mods/kiss-mini/register.tsx:85). A code report that says `done` with commits on its branch becomes `ready` (confirmed: mods/kiss-mini/register.tsx:621-623).
