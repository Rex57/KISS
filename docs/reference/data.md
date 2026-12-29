# Data reference

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 6543a6bfa384.

Every file and store that KISS reads or writes: its form, who writes it, who reads it, and what you may delete. KISS has
no database of its own: it keeps files in your repo's `.kiss/` folder, keys in Claude Code's plugin store (the mod only) and a
few files in your home folder (inferred: no code of KISS opens a database).

Other pages: [what KISS does](kiss-fsd.md), [the parts and the data flow](../../ARCHITECTURE.md),
[the commands](commands.md), [the settings and the facts-file lines](settings.md), [the rules that must hold](../../SPEC.md).

In this page, `R` is a run folder, `W` a run's worktree, `SCR` a run's scratch folder and `T` a mini task's folder.

## The stores at a glance

| Store | Holds | May you delete it? | Evidence |
|---|---|---|---|
| `<repo>/.kiss/project.md` | The facts file: how to run and test the project | No: each run reads it | (confirmed: skills/kiss-harness/SKILL.md:42-48) |
| `<repo>/.kiss/runs/<YYYY-MM-DD>-<name>/` | One harness run: spec, decisions, tickets, reviews | After its close. First answer its `## Look back: open` lines: the next run reads them there | (inferred: skills/kiss-harness/SKILL.md:57, 61-63, no KISS step deletes a run folder) |
| `<repo>/.kiss/runs/metrics.md` | One metrics line per run | Yes: the next record makes a new file, the old lines are lost | (confirmed: skills/kiss-harness/scripts/metrics.py:755-764) |
| `<repo>/.kiss/worktrees/<run>/` | The run's git worktree | The close removes it, never by force | (confirmed: skills/kiss-harness/references/close.md:55-67) |
| `<repo>/.kiss/worktrees/<run>-2/` | The git worktree of the second implementer, only in a run with two | The close removes it, never by force | (confirmed: skills/kiss-harness/SKILL.md:98-100, skills/kiss-harness/references/close.md:68-70) |
| `<repo>/.kiss/worktrees/mini-<id>/` | A mini code task's git worktree | Use Discard in the pane: it also removes the branch | (confirmed: mods/kiss-mini/register.tsx:985-1005) |
| `<repo>/.kiss/scratch/<run>/` | Test logs and copies of the code | After the close: the close removes only the copies that a dead agent left | (inferred: skills/kiss-harness/references/close.md:73-77, no step removes the folder) |
| `<repo>/.kiss/mini/<id>/` | One mini task's brief and report | The mod removes it 7 days after the task ends | (confirmed: mods/kiss-mini/register.tsx:467-488) |
| `<repo>/.kiss/design/<name>/` | The working files of a system design | Only when no run can reopen the design: the loop back reads its map | (confirmed: skills/kiss-system-design/SKILL.md:14-19, 74-76) |
| `<repo>/.kiss/clean/<date>.md` | A ranked clean-up list | Yes: no KISS step reads it later | (inferred: skills/kiss-code-clean/SKILL.md:66-73) |
| `<repo>/.kiss/docs-build/<name>/` | The build files of a PDF | Yes, when the PDF is in `docs/pdf/` | (inferred: skills/kiss-docs/references/pdf.md:20-22, 42-43) |
| The mod's store keys | The mini tasks and the host's beat | Not by hand: the mod removes them | (confirmed: mods/kiss-mini/register.tsx:482-488, 754-758) |
| `~/.cache/kiss-dream/<project>@<time>/` | One memory tidy-up's copies and drafts | The run moves it to the Trash at its end | (confirmed: skills/kiss-dream/SKILL.md:105-107) |
| `~/Library/Caches/kiss-heavy/` on macOS, else `~/.cache/kiss-heavy/` | The queue for the heavy tests of this computer: `gate`, `slot-<n>` and `end-<n>`. The files hold numbers only | Yes, when no heavy test runs or waits | (confirmed: skills/kiss-harness/scripts/heavy.py:18, 32-35, 115-137, 164-194, 237) |
| `<file>.kiss-backup-<time>` | The file as it was before `kiss-doctor` changed it | Yes, when you do not need the old text | (inferred: skills/kiss-doctor/scripts/doctor.py:520-530, no code removes a backup) |

**Git.** `kiss-harness` asks you to ignore `.kiss/runs/`, `.kiss/worktrees/`, `.kiss/scratch/` and `.playwright-mcp/`, or all of
`.kiss/` (confirmed: skills/kiss-harness/SKILL.md:49-51). The mod adds `.kiss/` to the repo's `.git/info/exclude` when git does not ignore it yet
(confirmed: mods/kiss-mini/register.tsx:65-76). `kiss-system-design`, `kiss-code-clean` and the PDF job add only their own folder to that file
(confirmed: skills/kiss-system-design/SKILL.md:15-17, skills/kiss-code-clean/SKILL.md:66-68, skills/kiss-docs/references/pdf.md:20-21). The facts file may be a tracked file (confirmed: skills/kiss-harness/references/close.md:7-8).

**Safe writes.** The scripts write `run.json`, `lanes.json`, `marks.json`, `decisions.md`, `metrics.md`, `calls.jsonl` and each file `kiss-doctor` edits into a
temporary file first, then rename it, so a stopped write keeps the old file. A left-over `*.tmp` or `*.kiss-new` file is safe to
delete (confirmed: skills/kiss-harness/scripts/prompt.py:205-215, skills/kiss-harness/scripts/proof.py:84-91, skills/kiss-harness/scripts/metrics.py:816-826, skills/kiss-doctor/scripts/doctor.py:551-569, skills/kiss-harness/scripts/tickets.py:260-269). `tickets.py pass` writes `tickets.json` that way too (confirmed: skills/kiss-harness/scripts/tickets.py:307). The other files of a run are written in place (confirmed: skills/kiss-harness/scripts/tickets.py:908-909).

## The run folder

`R` = `<repo>/.kiss/runs/<YYYY-MM-DD>-<name>/`. `<n>` is the number of the review round, from 1. A risky ticket's own review uses
`t<ticket number>` in its place (`review-t3.md`, then `t3-2`) (confirmed: skills/kiss-harness/SKILL.md:147-153, 163). The review of one implementer's work, in a run with two, uses `l1` or `l2` (`review-l1.md`, then `l1-2`) (confirmed: skills/kiss-harness/SKILL.md:171-176).
The folder of a run of KISS 3 can also hold `issues/` and `briefs/`: no script writes or reads them now
(inferred: skills/kiss-harness/scripts/tickets.py:894 has no `render` word, and `briefs.py` is gone).

| File | Form | Written by | Read by | Evidence |
|---|---|---|---|---|
| `spec.md` | Markdown by `templates/spec.md` | Controller | Implementer, reviewer | (confirmed: skills/kiss-harness/SKILL.md:78, skills/kiss-harness/templates/implementer.md:3, skills/kiss-harness/templates/reviewer.md:5) |
| `decisions.md` | Markdown, see [below](#decisionsmd) | Controller, `proof.py` | Agents, `proof.py`, `metrics.py` | (confirmed: skills/kiss-harness/references/spec-and-tickets.md:24-25, skills/kiss-harness/scripts/proof.py:70-91, skills/kiss-harness/scripts/metrics.py:664-691) |
| `prior-art.md` | One table row per project looked at | Research worker | Controller | (confirmed: skills/kiss-harness/SKILL.md:71-74) |
| `tickets.json` | JSON, see [below](#ticketsjson) | Controller; the implementer sets `passes` with `tickets.py pass` | `tickets.py`, `prompt.py` | (confirmed: skills/kiss-harness/SKILL.md:80-81, skills/kiss-harness/templates/implementer.md:13, skills/kiss-harness/scripts/tickets.py:288-308, skills/kiss-harness/scripts/prompt.py:96-97) |
| `tickets.orig.json` | A copy of `tickets.json` at the build start | `tickets.py freeze` | `tickets.py check` | (confirmed: skills/kiss-harness/scripts/tickets.py:899, 906-910) |
| `lanes.json` | `{"lanes": [[ids], ...], "one", "span", "could"}`: the tickets of each implementer; then the build weight with one implementer, with this plan, and with a second implementer | `tickets.py plan` | `tickets.py`, `prompt.py`, `metrics.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:162-187, 280-285, 919, skills/kiss-harness/scripts/prompt.py:297, skills/kiss-harness/scripts/metrics.py:725-732) |
| `marks.json` | `{"<ticket id>": {"sha", "s"}}`: the commit that holds the ticket, and the run's clock in seconds at the mark | `tickets.py pass` with a worktree | `tickets.py`, `metrics.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:272-277, 297-303, 311-321, skills/kiss-harness/scripts/metrics.py:733-737) |
| `tickets.lock` | Empty: a lock, so that two implementers never write `tickets.json` at the same time | `tickets.py pass` | `tickets.py pass` | (confirmed: skills/kiss-harness/scripts/tickets.py:288-292) |
| `run.json` | JSON, see [below](#runjson) | `prompt.py start`, `wait`, `budget` | `prompt.py`, `tickets.py`, `metrics.py`, `proof.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:218-275, skills/kiss-harness/scripts/proof.py:277-278, skills/kiss-harness/scripts/metrics.py:659-663, skills/kiss-harness/scripts/tickets.py:942) |
| `progress.md` | Markdown, see [below](#progressmd) | Controller (line 1), implementer | Agents, as the handoff | (confirmed: skills/kiss-harness/SKILL.md:101-102, skills/kiss-harness/templates/implementer.md:13, skills/kiss-harness/references/agents.md:21-24) |
| `review-<n>.md`, and `review-<n>b.md` for a second reviewer | The reviewer's last message; it ends with a JSON block of `findings`, `acceptance`, `checked`, `cannot_check` | Controller (`metrics.py --last`) | `prompt.py severity` | (confirmed: skills/kiss-harness/SKILL.md:161-170, skills/kiss-harness/templates/reviewer.md:26-27, skills/kiss-harness/scripts/prompt.py:68) |
| `sort-<n>.json` | `{"fix": [], "owner": [{"id", "question"}], "log": [], "dropped": [{"id", "why"}]}` | Controller | Controller | (confirmed: skills/kiss-harness/templates/severity.md:16-17) |
| `fix-<n>.md` | The fix list, one fix per finding | Controller | `prompt.py fix` | (confirmed: skills/kiss-harness/SKILL.md:195-197, skills/kiss-harness/scripts/prompt.py:68) |
| `answer-<n>.md` | The implementer's last message; it ends with a JSON block of `round`, `head`, `fixed`, `not_fixed` | Controller (`metrics.py --last`) | `prompt.py recheck` | (confirmed: skills/kiss-harness/SKILL.md:198-200, skills/kiss-harness/templates/fix.md:4-5, skills/kiss-harness/scripts/prompt.py:68) |
| `merge-gate.md` | The table of logged items, only when it has more than 10 rows | Controller | You | (confirmed: skills/kiss-harness/references/close.md:37-39) |
| `calls.jsonl` | One line per subagent tool call, see [below](#callsjsonl) | `metrics.py --record` | `metrics.py`, `guard.py unrecorded` | (confirmed: skills/kiss-harness/scripts/metrics.py:753-754, skills/kiss-dream/scripts/guard.py:137-164) |

One finding in `review-<n>.md` has the keys `id`, `ticket`, `rubric`, `severity`, `title`, `evidence`, `reproduced_in_app` and `fix`
(confirmed: skills/kiss-harness/templates/reviewer.md:24). A fault that the controller finds goes into a review file marked "not a review" (confirmed: skills/kiss-harness/SKILL.md:205-208).

### run.json

| Key | Form | Meaning | Evidence |
|---|---|---|---|
| `W`, `MAIN`, `SCR` | path | The run's worktree, the main checkout, the scratch folder | (confirmed: skills/kiss-harness/scripts/prompt.py:23-28, skills/kiss-harness/SKILL.md:104-106) |
| `PROJECT` | path | The facts file; the scripts read its lines through this path | (confirmed: skills/kiss-harness/scripts/prompt.py:23-28, 98-103, skills/kiss-harness/scripts/tickets.py:223) |
| `BR`, `BASE` | text | The run's branch; the commit it starts from | (confirmed: skills/kiss-harness/scripts/prompt.py:23-28, skills/kiss-harness/SKILL.md:104-105) |
| `W2`, `BR2` | path, text | The worktree and the branch of the second implementer, only in a run with two | (confirmed: skills/kiss-harness/scripts/prompt.py:23-28, skills/kiss-harness/SKILL.md:112-114) |
| `TITLE`, `APP` | text | The run's title; how to start the product, with its test data | (confirmed: skills/kiss-harness/SKILL.md:105-106) |
| `BUDGET` | whole number, seconds | Your budget; with no key, the scripts compute one | (confirmed: skills/kiss-harness/scripts/prompt.py:89-103, 222-225, 270) |
| `VERSION` | text | The KISS version that ran `start`, or `unknown` | (confirmed: skills/kiss-harness/scripts/prompt.py:226, 234) |
| `START` | number, seconds since 1970 | The run's start time | (confirmed: skills/kiss-harness/scripts/prompt.py:218, 234) |
| `WAITS` | list of seconds | Your answer times after the start; the clock leaves them out | (confirmed: skills/kiss-harness/scripts/prompt.py:106-108, 255-257) |
| `PRE_WAITS` | list of seconds | Your answer times before the start; only the metrics line counts them | (confirmed: skills/kiss-harness/scripts/prompt.py:255-257, skills/kiss-harness/scripts/metrics.py:708-710) |

A second `start` keeps `START`, `WAITS`, `PRE_WAITS` and `BUDGET`, and replaces every other key (confirmed: skills/kiss-harness/scripts/prompt.py:232-234).

### tickets.json

A list of tickets in build order. `tickets.py check` refuses any key that is not in this table (confirmed: skills/kiss-harness/scripts/tickets.py:91-93).

| Field | Form | Meaning | Evidence |
|---|---|---|---|
| `id` | like `T-1`, each one once | The ticket's name | (confirmed: skills/kiss-harness/scripts/tickets.py:47, 72-74, 94-95) |
| `title`, `spec` | text, not blank | What to build | (confirmed: skills/kiss-harness/scripts/tickets.py:75-77) |
| `acceptance` | list of text, not empty | The definition of done; `(reviewer) ` starts a line that only the reviewer checks | (confirmed: skills/kiss-harness/scripts/tickets.py:78-80, skills/kiss-harness/references/spec-and-tickets.md:53-56) |
| `passes` | true or false | Starts false; the implementer sets it to true | (confirmed: skills/kiss-harness/scripts/tickets.py:81-82, skills/kiss-harness/templates/implementer.md:13) |
| `files`, `symbols` | lists, optional | Hints for the implementer and the reviewer. `tickets.py plan` also reads `files`: two tickets that name the same file are built one after the other. `seeds`, from a run of KISS 3, is still accepted, and no script reads it | (confirmed: skills/kiss-harness/scripts/tickets.py:30-31, 51, 91, skills/kiss-harness/references/spec-and-tickets.md:49-52) |
| `depends_on` | list of ids, optional | The tickets that must be done first. With two implementers, a ticket also waits for the earlier one that names the same file | (confirmed: skills/kiss-harness/scripts/tickets.py:86-88, 142-159, 382-397, skills/kiss-harness/references/spec-and-tickets.md:45-47) |
| `risky` | true or false, optional | The reviewer checks this ticket alone | (confirmed: skills/kiss-harness/scripts/tickets.py:31, 51, skills/kiss-harness/SKILL.md:83-84, 147) |
| `weight` | 1, 2 or 3; none counts 1 | Its share of the time budget | (confirmed: skills/kiss-harness/scripts/tickets.py:89-90, skills/kiss-harness/scripts/prompt.py:97) |

After `freeze`, `check` compares the list with `tickets.orig.json` and refuses any change but `passes`, also an added, removed or moved
ticket (confirmed: skills/kiss-harness/scripts/tickets.py:96-103). A second `freeze` replaces the copy with no such check (confirmed: skills/kiss-harness/scripts/tickets.py:906-910).

### decisions.md

People and agents read this file. A script or a search reads only these line forms:

| Line | Written by | Read by, and the rule | Evidence |
|---|---|---|---|
| `Full check at <sha>: <result>` | Controller | `metrics.py --record` reads the last one: it must start with `pass`, and the sha (7 or more characters) must be `W`'s HEAD | (confirmed: skills/kiss-harness/references/close.md:21-22, skills/kiss-harness/scripts/metrics.py:669-677) |
| `Full check at <sha>: pass (remote proof)` | Controller | The same, and HEAD must have a `Remote proof at <sha>: pass` line | (confirmed: skills/kiss-harness/scripts/metrics.py:678-679) |
| `Remote proof at <40-character sha>: <result>` | `proof.py` only | `proof.py` and `metrics.py`. The result is `open`, `pass`, `fail`, `fail: the command pushed this commit to <names>, which no yes covers`, or `could not run: <why>`; a second proof of a sha replaces its line, and `could not run again: <why>` is the second in a row, or of one sha; an open line and one that could not run end with `; already on <names>` when a branch or tag that no yes covers held the commit before | (confirmed: skills/kiss-harness/scripts/proof.py:33, 70-83, 295-351, skills/kiss-harness/scripts/metrics.py:680-690) |
| `Remote push yes for <host>/<owner>/<name>: this run (owner)` | `proof.py --yes` | `proof.py`: your yes to push test branches in this run | (confirmed: skills/kiss-harness/scripts/proof.py:37, 202, 284-291) |
| `## Look back: open`, one line per question | Controller | Step 1 of the next run finds it with `grep` and asks each line; an answered line moves to `## Look back: answered` | (confirmed: skills/kiss-harness/SKILL.md:61-63, skills/kiss-harness/references/retro.md:23-25) |

Lines for people and agents only: `D<n>. <question>: <answer> (owner, or recommended and accepted, or default)`
(confirmed: skills/kiss-harness/references/spec-and-tickets.md:24-25), the "Triage" part (confirmed: skills/kiss-harness/SKILL.md:121-124), and `## Pause <time>` or `## Stop <time>` (confirmed: skills/kiss-harness/references/clock.md:3-6, 11-13).

### progress.md

Line 1 names the skills the run uses and their versions. Each ticket adds a `## <ID> <commit>` part: what was built, each
test with its result, then `Skipped:` and `Risk:`. Each fix round adds a `## Fix round <n>` part
(confirmed: skills/kiss-harness/SKILL.md:101-102, skills/kiss-harness/templates/implementer.md:13, skills/kiss-harness/templates/fix.md:4). No script reads it (inferred: the scripts only name its path in a prompt).

### calls.jsonl

`{"role", "tool", "blocked", "cwd", "input"}`: the role is `implementer`, `reviewers` or `controller`, and `input` keeps only
`command`, `file_path`, `pattern`, `path`, `glob` and `output_mode` (confirmed: skills/kiss-harness/scripts/metrics.py:61, 81-87, 476-477). `metrics.py` measures the CodeGraph
share from it when the transcripts are gone (confirmed: skills/kiss-harness/scripts/metrics.py:607-619).

## metrics.md

`.kiss/runs/metrics.md` has one line per run: `- <run>: Metrics: ...; Tokens: ...`. Only `metrics.py --record` writes it, and a second
record of a run replaces its line (confirmed: skills/kiss-harness/scripts/metrics.py:742-764). The words of the line are in the close (confirmed: skills/kiss-harness/references/close.md:31-36). `kiss-dream` reads it before it
moves transcripts: a run with a `run.json`, no `calls.jsonl` and no line here still needs them (confirmed: skills/kiss-dream/scripts/guard.py:137-164, skills/kiss-dream/SKILL.md:92-94).

## A mini task's folder

`T` = `<main checkout>/.kiss/mini/<id>/`. In no repository it is `$TMPDIR/kiss-mini/<id>/`, or `/tmp/kiss-mini/<id>/` with no
`TMPDIR` (confirmed: mods/kiss-mini/register.tsx:42-46, 808-810). The id is the date and time, `MMDD-HHMMSS`; the mod takes UTC and adds `-2` when the id is taken
(confirmed: mods/kiss-mini/register.tsx:1028-1034, skills/kiss-mini/SKILL.md:48).

| File | Holds | Written by | Evidence |
|---|---|---|---|
| `brief.md` | The worker's brief, at most 1,500 characters | The session, only without the mod | (confirmed: skills/kiss-mini/SKILL.md:56-57) |
| `task.md` | The task's whole text, only when the mod cut the brief | The mod | (confirmed: mods/kiss-mini/register.tsx:376-390, 826) |
| `report.md` | The worker's whole last message | The mod; without it, the session | (confirmed: mods/kiss-mini/register.tsx:567-568, 605-606, skills/kiss-mini/SKILL.md:66) |
| `scratch/` | The worker's scratch files and copies of the code, and each file it makes for a git-ignored folder of the main checkout | The worker | (confirmed: skills/kiss-mini/references/handoff.md:94-96, 99-101) |

The mod keeps the folder, and the task's key, while the task still holds a worktree or an undelivered branch, and for 7 days after it
ended or was delivered (confirmed: mods/kiss-mini/register.tsx:19, 482-488, 890-891). Without the mod, a merge or a discard removes only `scratch/` (confirmed: skills/kiss-mini/SKILL.md:86).

## The design, clean-up and PDF folders

| File | Form | Evidence |
|---|---|---|
| `.kiss/design/<name>/brief.md` | Product, users, problem, what done looks like, hard limits, glossary | (confirmed: skills/kiss-system-design/references/map.md:61-63) |
| `.kiss/design/<name>/map.md` | Destination, Notes, Decisions so far, Open decisions, Not yet clear, Out of scope | (confirmed: skills/kiss-system-design/references/map.md:20-42) |
| `.kiss/design/<name>/decisions/<nn>-<slug>.md` | Type, status and blockers, then Question, Answer, Rejected options | (confirmed: skills/kiss-system-design/references/map.md:44-59) |
| `.kiss/clean/<YYYY-MM-DD>.md` | The skipped parts, then a table: kind, where, evidence, strength, build, hot. `rank.py` never replaces a file: a second list of a day gets `-2`. Its input is a temporary JSON file outside the repo | (confirmed: skills/kiss-code-clean/scripts/rank.py:27-34, 71-78, skills/kiss-code-clean/SKILL.md:56-57, 69-70) |
| `.kiss/docs-build/<name>/` | Every build file of one PDF; the PDF itself goes to `docs/pdf/<kind>/` | (confirmed: skills/kiss-docs/references/pdf.md:20-22, 42-43) |

## The mod's store

The Claude Code mod keeps its tasks in the plugin store (`$.store`), which all sessions of the machine share
(confirmed: mods/kiss-mini/register.tsx:1-2). KISS installed and KISS loaded with `--plugin-dir` each have their own store (confirmed: mods/kiss-mini/register.tsx:839-842). Times are in
milliseconds (confirmed: mods/kiss-mini/register.tsx:19-24). The band and the pane draw from a copy of the tasks that each session refreshes (confirmed: mods/kiss-mini/register.tsx:31-32, 450-453).

| Key | Value | Removed | Evidence |
|---|---|---|---|
| `kiss-mini/task/<id>` | One `Task` (below) | With the task's folder, after 7 days | (confirmed: mods/kiss-mini/register.tsx:10, 35, 482-488) |
| `kiss-mini/host` | `{sessionId, beat}`: the background host that new tasks go to, and its last beat (one per minute) | By a host whose own folder is gone | (confirmed: mods/kiss-mini/register.tsx:11, 856-860, 1013-1026, 1070-1074) |
| `kiss-mini/beat/<sessionId>` | `{sessionId, beat}`: one per host | When the beat is 3 minutes old, or its host's folder is gone | (confirmed: mods/kiss-mini/register.tsx:12-13, 90, 754-758, 1017-1024) |

### The fields of a Task

| Field | Form | Meaning | Evidence |
|---|---|---|---|
| `id` | text | The task's id | (confirmed: mods/kiss-mini/types.d.ts:7, mods/kiss-mini/register.tsx:1028-1034) |
| `kind` | `question`, `code`, `bug`, `watch` | The kind of task | (confirmed: mods/kiss-mini/types.d.ts:8) |
| `title` | text | The task's words, or the title of a hand-off | (confirmed: mods/kiss-mini/types.d.ts:44, mods/kiss-mini/register.tsx:1098, 1141) |
| `brief` | text | A hand-off's own brief; absent for your `/kiss-mini` | (confirmed: mods/kiss-mini/types.d.ts:38-39) |
| `now` | true | `--now`: the worker skips its three checks | (confirmed: mods/kiss-mini/types.d.ts:40-41) |
| `return` | true or false | The report goes back to the sender as one message | (confirmed: mods/kiss-mini/types.d.ts:42-43) |
| `sender`, `cwd` | session id, path | The session that asked, and its folder | (confirmed: mods/kiss-mini/types.d.ts:45-46, mods/kiss-mini/register.tsx:1097-1098) |
| `key` | random UUID | An answer or a stop must carry it | (confirmed: mods/kiss-mini/types.d.ts:22-23, mods/kiss-mini/register.tsx:1098, 1212-1219) |
| `state` | `working`, `waiting for you`, `ready`, `watching`, `done`, `failed` | Where the task is | (confirmed: mods/kiss-mini/types.d.ts:3, 47) |
| `wait` | `permission` | It waits for a permission in the host session, not for an answer | (confirmed: mods/kiss-mini/types.d.ts:34-35) |
| `started`, `finished` | time | When you asked; when the report or the stop came | (confirmed: mods/kiss-mini/types.d.ts:48-49, mods/kiss-mini/register.tsx:550, 609) |
| `claimed` | time | The start of the worker's 90 minutes; it starts again after a wait | (confirmed: mods/kiss-mini/types.d.ts:24-25, mods/kiss-mini/register.tsx:595, 719, 826-829) |
| `host`, `agentId` | ids | The host session and the worker | (confirmed: mods/kiss-mini/types.d.ts:52-53, mods/kiss-mini/register.tsx:792, 834-836) |
| `made` | true | Its worktree is made | (confirmed: mods/kiss-mini/types.d.ts:32-33) |
| `step`, `total` | numbers | The worker's progress, step n of m | (confirmed: mods/kiss-mini/types.d.ts:16-18, mods/kiss-mini/register.tsx:1152-1158) |
| `lastTool`, `calls` | text, list of 5 | The worker's last tool calls, 100 characters each | (confirmed: mods/kiss-mini/types.d.ts:19-20, mods/kiss-mini/register.tsx:1192-1199) |
| `status` | text | A worker's one-line status, or a watch's last result | (confirmed: mods/kiss-mini/types.d.ts:12, mods/kiss-mini/register.tsx:777, 739) |
| `statusAt` | time | When a new status line was last asked for | (confirmed: mods/kiss-mini/types.d.ts:21, mods/kiss-mini/register.tsx:1197-1202) |
| `watch`, `target` | `pr`, `run` or `test`; text | What a watch checks: a number, an id or a command | (confirmed: mods/kiss-mini/types.d.ts:9-11, mods/kiss-mini/register.tsx:490-494) |
| `next`, `every` | time, milliseconds | The next check, and the gap between checks | (confirmed: mods/kiss-mini/types.d.ts:13-14, mods/kiss-mini/register.tsx:727-739) |
| `changes`, `seen` | numbers | The changes a watch saw, and those the sender was told of | (confirmed: mods/kiss-mini/types.d.ts:15, 36-37, mods/kiss-mini/register.tsx:457-460) |
| `stopped` | true | Stopped by you, the time limit or a failed start | (confirmed: mods/kiss-mini/types.d.ts:26-27) |
| `sentBack` | true | The report went back to the worker once | (confirmed: mods/kiss-mini/types.d.ts:28-29) |
| `late` | true | The report that came after a stop is saved | (confirmed: mods/kiss-mini/types.d.ts:30-31) |
| `report` | text | The summary (600 characters), or the reason of the stop | (confirmed: mods/kiss-mini/types.d.ts:54, mods/kiss-mini/register.tsx:85, 550, 609) |
| `folder`, `log` | paths | `T`, and its `report.md` | (confirmed: mods/kiss-mini/types.d.ts:55-57, mods/kiss-mini/register.tsx:605-609) |
| `notified`, `rmToasted` | true | Its end, or a failed folder removal, was shown once | (confirmed: mods/kiss-mini/types.d.ts:58-60, mods/kiss-mini/register.tsx:461-462, 475-478) |
| `repo`, `base`, `branch`, `worktree` | paths, names | A code task's main checkout, base branch, `mini/<id>` branch and worktree | (confirmed: mods/kiss-mini/types.d.ts:61-64, 75-77, mods/kiss-mini/register.tsx:58-63, 1113) |
| `diff`, `ahead`, `head` | text, number, sha | At the report: the change's size, its commits, its last commit | (confirmed: mods/kiss-mini/types.d.ts:65-69, mods/kiss-mini/register.tsx:614-618) |
| `tests`, `pr` | text | The report's `Tests:` line, and its pull request body | (confirmed: mods/kiss-mini/types.d.ts:70-71, mods/kiss-mini/register.tsx:619-620) |
| `busy` | `merge`, `push`, `pr`, `discard` | A delivery under way | (confirmed: mods/kiss-mini/types.d.ts:1, 73-74, mods/kiss-mini/register.tsx:931) |
| `delivered`, `deliveredAt` | the same words; time | How and when it was delivered. A press then drops `pr`, `diff` and `tests` | (confirmed: mods/kiss-mini/types.d.ts:50-51, 72, mods/kiss-mini/register.tsx:1005-1006) |

## kiss-dream's private folder

`~/.cache/kiss-dream/<project>@<YYYYMMDD-HHMMSS>/`, mode 700; `XDG_CACHE_HOME` moves `~/.cache`. `<project>` is the name of the folder
that holds the memory folder (confirmed: skills/kiss-dream/scripts/guard.py:25-30, 44-57).

| Part | Holds | Evidence |
|---|---|---|
| `first/` | The memory folder at the start, for the loss check | (confirmed: skills/kiss-dream/scripts/guard.py:54, skills/kiss-dream/SKILL.md:30-31, 70-71) |
| `expected/` | The memory folder as this run left it; a difference stops a write | (confirmed: skills/kiss-dream/scripts/guard.py:90-118) |
| `drafts/` | The new notes and the new index, before the write | (confirmed: skills/kiss-dream/scripts/guard.py:56, skills/kiss-dream/SKILL.md:59-60) |
| `copy-2/`, `copy-3/` | A new copy after another session changed a note | (confirmed: skills/kiss-dream/scripts/guard.py:167-176) |
| `recall.md` | The recall questions with their true answers | (confirmed: skills/kiss-dream/SKILL.md:55-58) |
| The agentmemory backup | The answer of `GET /agentmemory/memories`; a copy goes to `~/.agentmemory/backups/memories-<date>-before-<repo>-tidy.json` | (confirmed: skills/kiss-dream/SKILL.md:83-86) |

It changes the memory folder (`~/.claude/projects/*<repo>*/memory/` on Claude Code) only through `guard.py`
(confirmed: skills/kiss-dream/SKILL.md:21, 24-28). It reads the lock `.consolidate-lock` there and never writes or removes it (confirmed: skills/kiss-dream/scripts/guard.py:15-18, 60-79). The memory gate holds
the form of a note: `name`, `description` and `type` in the front matter, one index line, no secret (confirmed: skills/kiss-dream/scripts/check_memory.py:7-12). Old notes,
old transcripts and this folder go to a dated folder in the Trash, never to `rm -rf` (confirmed: skills/kiss-dream/SKILL.md:14-15, 95-100, 105-107).

## Files outside .kiss/ that KISS changes

| File | What KISS writes | Backup first? | Evidence |
|---|---|---|---|
| `~/.claude/settings.json` | `env.KISS_FEEDBACK` (`kiss-doctor feedback`); `mcp__codegraph__*` in `permissions.allow` (`kiss-doctor setup`) | Yes, when the file exists | (confirmed: skills/kiss-doctor/scripts/doctor.py:458-459, 499-507, 533-548, 746-753) |
| `~/.claude/rules/kiss.md` | A copy of `rules/codegraph.md` | Yes, when the old copy differs | (confirmed: skills/kiss-doctor/scripts/doctor.py:289-299, 855-861) |
| `~/.claude/CLAUDE.md`, or the file that holds the rule | Its CodeGraph section is moved out or replaced | Yes | (confirmed: skills/kiss-doctor/scripts/doctor.py:267-286, 302-323, 855-871) |
| `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md` | The rule appended, or its old section replaced | No for an append; yes for a replace | (confirmed: skills/kiss-doctor/scripts/doctor.py:111-138, 260-279, 733-738, 891-894) |
| `~/.local/bin/cgcallers` | A copy of `cgcallers.py` | No | (confirmed: skills/kiss-doctor/scripts/doctor.py:592-594, 760-764, 851) |
| `<repo>/.git/info/exclude` | The ignore line of a `.kiss/` folder, appended | No | (confirmed: mods/kiss-mini/register.tsx:65-76, skills/kiss-mini/SKILL.md:50-53) |
| `<repo>/.codegraph/` | CodeGraph's index: `codegraph init` and `sync` write it | No: CodeGraph can build it again | (confirmed: skills/kiss-doctor/scripts/doctor.py:595-596, skills/kiss-harness/SKILL.md:98) |
| `.kiss/leak-words.txt` of the KISS repo | The private words for `tools/leak_scan.py`: one pattern per line, `#` starts a comment. The owner writes it; only the scan reads it | Keep it, and never commit it: without it the scan refuses | (confirmed: tools/leak_scan.py:11-12, 32-53) |
| `bench/results/<experiment>/` of the KISS repo | The benchmark's raw logs, diffs and grades. They hold paths of the computer, so git ignores them | Keep it: `report` and `publish` read it | (confirmed: bench/bench.py:23, .gitignore) |
| `bench/report/result.md` of the KISS repo | The benchmark's public averages: names and numbers only | Git holds it | (confirmed: bench/bench.py:422-462) |
| `<repo>/tools/check_docs.py` | The docs gate, your own copy; its `CONFIG` stays yours | Git holds it | (confirmed: skills/kiss-housekeeping/SKILL.md:70, 101) |
| `inventory.json` | kiss-housekeeping's list of the Markdown files, in the folder the command runs in; you may delete it after the run | No | (confirmed: skills/kiss-housekeeping/SKILL.md:35) |
| `<repo>/docs/` and the root pages | The pages of `kiss-docs` and `kiss-housekeeping`; their homes are in [the docs standard](../../skills/kiss-housekeeping/standard.md) | Git holds them | (confirmed: skills/kiss-docs/SKILL.md:31-33) |

A backup is a whole copy beside the file, `<file>.kiss-backup-<YYYYMMDD-HHMMSS>`, with `-2` for a second one in the same second
(confirmed: skills/kiss-doctor/scripts/doctor.py:520-530). `CLAUDE_CONFIG_DIR`, `CODEX_HOME` and `KISS_BIN` move these files ([settings](settings.md)). An agent's own install
commands write its plugin and MCP files, not KISS (confirmed: skills/kiss-doctor/scripts/doctor.py:618-647).

## Files KISS only reads

| File | Read by | For | Evidence |
|---|---|---|---|
| `~/.claude/projects/*/<session>.jsonl`, and `agent-<id>.jsonl` with `agent-<id>.meta.json` under it | `metrics.py`; `kiss-dream` moves old ones to the Trash | Tokens, tool calls, an agent's last message | (confirmed: skills/kiss-harness/scripts/metrics.py:25-30, 142-156, skills/kiss-dream/SKILL.md:95-100) |
| The version folders beside the running KISS | `prompt.py` | A newer installed KISS | (confirmed: skills/kiss-harness/scripts/prompt.py:182-202) |
| Each agent's instructions, plugin list and skill folders | `kiss-doctor` | The CodeGraph rule and the skills | (confirmed: skills/kiss-doctor/scripts/doctor.py:101-138) |
| `.zshrc` and the other shell profiles, the project's `.claude/` settings, `~/.gemini/settings.json`, `~/.gemini/config/mcp_config.json` | `kiss-doctor` | Where the feedback mode is set; CodeGraph's MCP server | (confirmed: skills/kiss-doctor/scripts/doctor.py:413-433, 455-490) |

## upstream.json

`.claude/skills/kiss-check-update/upstream.json` is a tracked file of the KISS repo, for its owner only: the record of each outside
source at the version KISS was last compared with (confirmed: .claude/skills/kiss-check-update/SKILL.md:3, 8-12). `check_update.py` reads it, and `--update <name>` writes the
named sources (confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:254-270).

| Key of a source | Holds | Evidence |
|---|---|---|
| `name` | The source: `mattpocock-skills`, `ponytail`, `codegraph`, `claude-code-mods` | (confirmed: .claude/skills/kiss-check-update/upstream.json:4, 112, 150, 191) |
| `repo`, `tag` | A GitHub source and its release | (confirmed: .claude/skills/kiss-check-update/upstream.json:5-6, 113-114) |
| `called` | The skills KISS calls: `skill`, `path` | (confirmed: .claude/skills/kiss-check-update/upstream.json:7-44) |
| `files` | The files KISS copies rules from: `path`, `fingerprint` (git's blob sha), `kiss_files` | (confirmed: .claude/skills/kiss-check-update/upstream.json:45-109, .claude/skills/kiss-check-update/scripts/check_update.py:61-62) |
| `package`, `github`, `tool`, `version`, `commands` | CodeGraph: its npm package, its version, and the flags KISS uses per command | (confirmed: .claude/skills/kiss-check-update/upstream.json:149-189) |
| `build` | The Claude Code build that the mod was checked on | (confirmed: .claude/skills/kiss-check-update/upstream.json:190-193) |

## Secrets

KISS asks for no password and stores none on purpose (not confirmed: no line of the code states it for every store). What is known:

- A hand-off brief and a feedback block must hold no secret (confirmed: skills/kiss-mini/references/handoff.md:47, rules/feedback.md:25-27).
- A reviewer writes a test token to a file in `SCR` and prints only its path, so `.kiss/scratch/` can hold test tokens
  (confirmed: skills/kiss-harness/templates/reviewer.md:3). The facts file names the test accounts and how to sign in (confirmed: skills/kiss-harness/templates/project.md:47-51).
- `calls.jsonl` keeps each Bash command whole, and the mod's store keeps the start of a worker's last 5 calls, so a secret typed
  into a command is saved there (inferred: skills/kiss-harness/scripts/metrics.py:61, 476-477, mods/kiss-mini/register.tsx:1192-1199).
- A backup of `settings.json` holds every value of that file, also a secret in its `env` (inferred: skills/kiss-doctor/scripts/doctor.py:520-530).
- kiss-dream's folder holds the old notes, secrets too, until the Trash; the memory gate fails a new note with a secret
  (confirmed: skills/kiss-dream/SKILL.md:106-107, skills/kiss-dream/scripts/check_memory.py:20-22, 60-62).
- A task's `key` is a random value for the mod's own messages, not a login (confirmed: mods/kiss-mini/register.tsx:1212-1213).
- `proof.py` records only the host, owner and name of the repo, because its address can hold a token (confirmed: skills/kiss-harness/scripts/proof.py:124-131, 288-289).

## Open questions

- Where does Claude Code keep the plugin store on disk, and how does a user clear it? (not confirmed: the mod only calls `$.store`)
- Should a step remove `.kiss/scratch/<run>/` after the close? None does (inferred: skills/kiss-harness/references/close.md:73-77).
- The `status` word without the mod lists only folders with a `brief.md`, and the mod writes none: must it also list
  the tasks of the mod?
  (confirmed: skills/kiss-mini/SKILL.md:78-79, mods/kiss-mini/register.tsx:820-832)