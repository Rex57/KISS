# Data reference

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 2266ddea1d7c.

Every file and store that KISS reads or writes: its form, who writes it, who reads it, and what you may delete. KISS has
no database of its own: it keeps files in your repo's `.kiss/` folder, keys in Claude Code's plugin store (the mod only) and a
few files in your home folder (inferred: no code of KISS opens a database).

Other pages: [what KISS does](kiss-fsd.md), [the parts and the data flow](../../ARCHITECTURE.md),
[the commands](commands.md), [the settings and the facts-file lines](settings.md), [the rules that must hold](../../SPEC.md).

In this page, `R` is a run folder, `W` a run's worktree, `SCR` a run's scratch folder and `T` a mini task's folder.

## The stores at a glance

| Store | Holds | May you delete it? | Evidence |
|---|---|---|---|
| `<repo>/.kiss/project.md` | The facts file: how to run and test the project | No: each run reads it | (confirmed: skills/kiss-harness/SKILL.md:40-46) |
| `<repo>/.kiss/runs/<YYYY-MM-DD>-<name>/` | One harness run: spec, decisions, tickets, reviews | After its close. First answer its `## Look back: open` lines: the next run reads them there | (inferred: skills/kiss-harness/SKILL.md:56-58, no KISS step deletes a run folder) |
| `<repo>/.kiss/runs/metrics.md` | One metrics line per run | Yes: the next record makes a new file, the old lines are lost | (confirmed: skills/kiss-harness/scripts/metrics.py:708-717) |
| `<repo>/.kiss/worktrees/<run>/` | The run's git worktree | The close removes it, never by force | (confirmed: skills/kiss-harness/references/close.md:58-70) |
| `<repo>/.kiss/worktrees/mini-<id>/` | A mini code task's git worktree | Use Discard in the pane: it also removes the branch | (confirmed: mods/kiss-mini/register.tsx:989-1009) |
| `<repo>/.kiss/scratch/<run>/` | Test logs and copies of the code | After the close: the close removes only the copies that a dead agent left | (inferred: skills/kiss-harness/references/close.md:73-77, no step removes the folder) |
| `<repo>/.kiss/mini/<id>/` | One mini task's brief, seed and report | The mod removes it 7 days after the task ends | (confirmed: mods/kiss-mini/register.tsx:471-492) |
| `<repo>/.kiss/design/<name>/` | The working files of a system design | Only when no run can reopen the design: the loop back reads its map | (confirmed: skills/kiss-system-design/SKILL.md:14-19, 78-80) |
| `<repo>/.kiss/clean/<date>.md` | A ranked clean-up list | Yes: no KISS step reads it later | (inferred: skills/kiss-code-clean/SKILL.md:70-79) |
| `<repo>/.kiss/docs-build/<name>/` | The build files of a PDF | Yes, when the PDF is in `docs/pdf/` | (inferred: skills/kiss-docs/references/pdf.md:20-22, 42-43) |
| The mod's store keys | The mini tasks and the host's beat | Not by hand: the mod removes them | (confirmed: mods/kiss-mini/register.tsx:486-492, 758-762) |
| `~/.cache/kiss-dream/<project>@<time>/` | One memory tidy-up's copies and drafts | The run moves it to the Trash at its end | (confirmed: skills/kiss-dream/SKILL.md:113-117) |
| `<file>.kiss-backup-<time>` | The file as it was before `kiss-doctor` changed it | Yes, when you do not need the old text | (inferred: skills/kiss-doctor/scripts/doctor.py:496-506, no code removes a backup) |

**Git.** `kiss-harness` asks you to ignore `.kiss/runs/`, `.kiss/worktrees/`, `.kiss/scratch/` and `.playwright-mcp/`, or all of
`.kiss/` (confirmed: skills/kiss-harness/SKILL.md:47-49). The mod adds `.kiss/` to the repo's `.git/info/exclude` when git does not ignore it yet
(confirmed: mods/kiss-mini/register.tsx:65-76). `kiss-system-design`, `kiss-code-clean` and the PDF job add only their own folder to that file
(confirmed: skills/kiss-system-design/SKILL.md:15-17, skills/kiss-code-clean/SKILL.md:73-76, skills/kiss-docs/references/pdf.md:20-21). The facts file may be a tracked file (confirmed: skills/kiss-harness/references/close.md:7-8).

**Safe writes.** The scripts write `run.json`, `decisions.md`, `metrics.md`, `calls.jsonl` and each file `kiss-doctor` edits into a
temporary file first, then rename it, so a stopped write keeps the old file. A left-over `*.tmp` or `*.kiss-new` file is safe to
delete (confirmed: skills/kiss-harness/scripts/prompt.py:178-188, skills/kiss-harness/scripts/proof.py:73-80, skills/kiss-harness/scripts/metrics.py:758-768, skills/kiss-doctor/scripts/doctor.py:527-545). The other files of a run are written in place (confirmed: skills/kiss-harness/scripts/tickets.py:181-182, 423-424, skills/kiss-harness/scripts/briefs.py:118-120).

## The run folder

`R` = `<repo>/.kiss/runs/<YYYY-MM-DD>-<name>/`. `<n>` is the number of the review round, from 1. A risky ticket's own review uses
`t<ticket number>` in its place (`review-t3.md`, then `t3-2`) (confirmed: skills/kiss-harness/SKILL.md:137-140, 149-150).

| File | Form | Written by | Read by | Evidence |
|---|---|---|---|---|
| `spec.md` | Markdown by `templates/spec.md` | Controller | Implementer, reviewer | (confirmed: skills/kiss-harness/SKILL.md:78, skills/kiss-harness/templates/implementer.md:3, skills/kiss-harness/templates/reviewer.md:5) |
| `decisions.md` | Markdown, see [below](#decisionsmd) | Controller, `proof.py` | Agents, `proof.py`, `metrics.py` | (confirmed: skills/kiss-harness/references/spec-and-tickets.md:23-24, skills/kiss-harness/scripts/proof.py:59-80, skills/kiss-harness/scripts/metrics.py:634-661) |
| `prior-art.md` | One table row per project looked at | Research worker | Controller | (confirmed: skills/kiss-harness/SKILL.md:73-74) |
| `tickets.json` | JSON, see [below](#ticketsjson) | Controller; the implementer sets `passes` | `tickets.py`, `briefs.py`, `prompt.py` | (confirmed: skills/kiss-harness/SKILL.md:79-80, skills/kiss-harness/templates/implementer.md:11, skills/kiss-harness/scripts/prompt.py:90-91) |
| `tickets.orig.json` | A copy of `tickets.json` at the build start | `tickets.py freeze` | `tickets.py check` | (confirmed: skills/kiss-harness/scripts/tickets.py:413-425) |
| `issues/<ID>.md` | One ticket as Markdown | `tickets.py render` | `briefs.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:172-182, skills/kiss-harness/scripts/briefs.py:98) |
| `briefs/task-<ID>-brief.md`, `briefs/seed-<ID>.md` | The ticket's brief; CodeGraph's output for it | `briefs.py`, by hand: no step of a run starts it | Who started it | (confirmed: skills/kiss-harness/scripts/briefs.py:95-121) |
| `run.json` | JSON, see [below](#runjson) | `prompt.py start`, `wait`, `budget` | `prompt.py`, `tickets.py`, `metrics.py`, `proof.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:191-241, skills/kiss-harness/scripts/proof.py:264-265, skills/kiss-harness/scripts/metrics.py:629-633, skills/kiss-harness/scripts/tickets.py:440) |
| `progress.md` | Markdown, see [below](#progressmd) | Controller (line 1), implementer | Agents, as the handoff | (confirmed: skills/kiss-harness/SKILL.md:98-99, skills/kiss-harness/templates/implementer.md:11, skills/kiss-harness/references/agents.md:21-22) |
| `review-<n>.md`, and `review-<n>b.md` for a second reviewer | The reviewer's last message; it ends with a JSON block of `findings`, `acceptance`, `checked`, `cannot_check` | Controller (`metrics.py --last`) | `prompt.py severity` | (confirmed: skills/kiss-harness/SKILL.md:148-155, skills/kiss-harness/templates/reviewer.md:29-30, skills/kiss-harness/scripts/prompt.py:62) |
| `sort-<n>.json` | `{"fix": [], "owner": [{"id", "question"}], "log": [], "dropped": [{"id", "why"}]}` | Controller | Controller | (confirmed: skills/kiss-harness/templates/severity.md:13-16) |
| `fix-<n>.md` | The fix list, one fix per finding | Controller | `prompt.py fix` | (confirmed: skills/kiss-harness/SKILL.md:169-173, skills/kiss-harness/scripts/prompt.py:62) |
| `answer-<n>.md` | The implementer's last message; it ends with a JSON block of `round`, `head`, `fixed`, `not_fixed` | Controller (`metrics.py --last`) | `prompt.py recheck` | (confirmed: skills/kiss-harness/SKILL.md:175-178, skills/kiss-harness/templates/fix.md:4-5, skills/kiss-harness/scripts/prompt.py:62) |
| `merge-gate.md` | The table of logged items, only when it has more than 10 rows | Controller | You | (confirmed: skills/kiss-harness/references/close.md:40-42) |
| `calls.jsonl` | One line per subagent tool call, see [below](#callsjsonl) | `metrics.py --record` | `metrics.py`, `guard.py unrecorded` | (confirmed: skills/kiss-harness/scripts/metrics.py:706-707, skills/kiss-dream/scripts/guard.py:137-164) |

One finding in `review-<n>.md` has the keys `id`, `ticket`, `rubric`, `severity`, `title`, `evidence`, `reproduced_in_app` and `fix`
(confirmed: skills/kiss-harness/templates/reviewer.md:22). A fault that the controller finds goes into a review file marked "not a review" (confirmed: skills/kiss-harness/SKILL.md:183-184).

### run.json

| Key | Form | Meaning | Evidence |
|---|---|---|---|
| `W`, `MAIN`, `SCR` | path | The run's worktree, the main checkout, the scratch folder | (confirmed: skills/kiss-harness/scripts/prompt.py:22-23, skills/kiss-harness/SKILL.md:100-101) |
| `PROJECT` | path | The facts file; the scripts read its lines through this path | (confirmed: skills/kiss-harness/scripts/prompt.py:22-23, 92-97, skills/kiss-harness/scripts/tickets.py:129-136) |
| `BR`, `BASE` | text | The run's branch; the commit it starts from | (confirmed: skills/kiss-harness/scripts/prompt.py:22-23, skills/kiss-harness/SKILL.md:100-101) |
| `TITLE`, `APP` | text | The run's title; how to start the product, with its test data | (confirmed: skills/kiss-harness/SKILL.md:101-102) |
| `BUDGET` | whole number, seconds | Your budget; with no key, the scripts compute one | (confirmed: skills/kiss-harness/scripts/prompt.py:83-97, 195-198, 236) |
| `VERSION` | text | The KISS version that ran `start`, or `unknown` | (confirmed: skills/kiss-harness/scripts/prompt.py:199, 203) |
| `START` | number, seconds since 1970 | The run's start time | (confirmed: skills/kiss-harness/scripts/prompt.py:191, 203) |
| `WAITS` | list of seconds | Your answer times after the start; the clock leaves them out | (confirmed: skills/kiss-harness/scripts/prompt.py:100-102, 221-223) |
| `PRE_WAITS` | list of seconds | Your answer times before the start; only the metrics line counts them | (confirmed: skills/kiss-harness/scripts/prompt.py:221-223, skills/kiss-harness/scripts/metrics.py:678-680) |

A second `start` keeps `START`, `WAITS`, `PRE_WAITS` and `BUDGET`, and replaces every other key (confirmed: skills/kiss-harness/scripts/prompt.py:201-203).

### tickets.json

A list of tickets in build order. `tickets.py check` refuses any key that is not in this table (confirmed: skills/kiss-harness/scripts/tickets.py:75-77).

| Field | Form | Meaning | Evidence |
|---|---|---|---|
| `id` | like `T-1`, each one once | The ticket's name | (confirmed: skills/kiss-harness/scripts/tickets.py:32, 56-58, 78-79) |
| `title`, `spec` | text, not blank | What to build | (confirmed: skills/kiss-harness/scripts/tickets.py:59-61) |
| `acceptance` | list of text, not empty | The definition of done; `(reviewer) ` starts a line that only the reviewer checks | (confirmed: skills/kiss-harness/scripts/tickets.py:62-64, skills/kiss-harness/references/spec-and-tickets.md:61-65) |
| `passes` | true or false | Starts false; the implementer sets it to true | (confirmed: skills/kiss-harness/scripts/tickets.py:65-66, skills/kiss-harness/templates/implementer.md:20) |
| `files`, `symbols` | lists, optional | Hints for the implementer and the reviewer. `seeds` is still accepted; only `briefs.py` reads it | (confirmed: skills/kiss-harness/scripts/tickets.py:21-22, 35, skills/kiss-harness/scripts/briefs.py:66-86) |
| `depends_on` | list of ids, optional | The tickets that must be done first | (confirmed: skills/kiss-harness/scripts/tickets.py:70-72, skills/kiss-harness/references/spec-and-tickets.md:54-56) |
| `risky` | true or false, optional | The reviewer checks this ticket alone | (confirmed: skills/kiss-harness/scripts/tickets.py:22, 35, skills/kiss-harness/SKILL.md:137-138) |
| `weight` | 1, 2 or 3; none counts 1 | Its share of the time budget | (confirmed: skills/kiss-harness/scripts/tickets.py:73-74, skills/kiss-harness/scripts/prompt.py:91) |

After `freeze`, `check` compares the list with `tickets.orig.json` and refuses any change but `passes`, also an added, removed or moved
ticket (confirmed: skills/kiss-harness/scripts/tickets.py:80-87). A second `freeze` replaces the copy with no such check (confirmed: skills/kiss-harness/scripts/tickets.py:421-425).

### decisions.md

People and agents read this file. A script or a search reads only these line forms:

| Line | Written by | Read by, and the rule | Evidence |
|---|---|---|---|
| `Full check at <sha>: <result>` | Controller | `metrics.py --record` reads the last one: it must start with `pass`, and the sha (7 or more characters) must be `W`'s HEAD | (confirmed: skills/kiss-harness/references/close.md:20-21, skills/kiss-harness/scripts/metrics.py:639-647) |
| `Full check at <sha>: pass (remote proof)` | Controller | The same, and HEAD must have a `Remote proof at <sha>: pass` line | (confirmed: skills/kiss-harness/scripts/metrics.py:648-649) |
| `Remote proof at <40-character sha>: <result>` | `proof.py` only | `proof.py` and `metrics.py`. The result is `open` (`open; already on <names>` when a branch or tag that no yes covers held the commit before), `pass`, `fail`, `fail: the command pushed this commit to <names>, which no yes covers`, or `could not run: <why>`; a second proof of a sha replaces its line | (confirmed: skills/kiss-harness/scripts/proof.py:32, 59-72, 282-327, skills/kiss-harness/scripts/metrics.py:650-660) |
| `Remote push yes for <host>/<owner>/<name>: this run (owner)` | `proof.py --yes` | `proof.py`: your yes to push test branches in this run | (confirmed: skills/kiss-harness/scripts/proof.py:36, 191, 271-278) |
| `## Look back: open`, one line per question | Controller | Step 1 of the next run finds it with `grep` and asks each line; an answered line moves to `## Look back: answered` | (confirmed: skills/kiss-harness/SKILL.md:56-58, skills/kiss-harness/references/retro.md:25-27) |

Lines for people and agents only: `D<n>. <question>: <answer> (owner, or recommended and accepted, or default)`
(confirmed: skills/kiss-harness/references/spec-and-tickets.md:23-24), the "Triage" part (confirmed: skills/kiss-harness/SKILL.md:115-117), and `## Pause <time>` or `## Stop <time>` (confirmed: skills/kiss-harness/references/clock.md:3-10).

### progress.md

Line 1 names the skills the run uses and their versions. Each ticket adds a `## <ID> <commit>` part: what was built, each
test with its result, then `Skipped:` and `Risk:`. Each fix round adds a `## Fix round <n>` part
(confirmed: skills/kiss-harness/SKILL.md:98-99, skills/kiss-harness/templates/implementer.md:11, skills/kiss-harness/templates/fix.md:4). No script reads it (inferred: the scripts only name its path in a prompt).

### calls.jsonl

`{"role", "tool", "blocked", "cwd", "input"}`: the role is `implementer`, `reviewers` or `controller`, and `input` keeps only
`command`, `file_path`, `pattern`, `path`, `glob` and `output_mode` (confirmed: skills/kiss-harness/scripts/metrics.py:60, 80-86, 463-464). `metrics.py` measures the CodeGraph
share from it when the transcripts are gone (confirmed: skills/kiss-harness/scripts/metrics.py:594-606).

## metrics.md

`.kiss/runs/metrics.md` has one line per run: `- <run>: Metrics: ...; Tokens: ...`. Only `metrics.py --record` writes it, and a second
record of a run replaces its line (confirmed: skills/kiss-harness/scripts/metrics.py:695-717). The words of the line are in the close (confirmed: skills/kiss-harness/references/close.md:31-39). `kiss-dream` reads it before it
moves transcripts: a run with a `run.json`, no `calls.jsonl` and no line here still needs them (confirmed: skills/kiss-dream/scripts/guard.py:137-164, skills/kiss-dream/SKILL.md:100-102).

## A mini task's folder

`T` = `<main checkout>/.kiss/mini/<id>/`. In no repository it is `$TMPDIR/kiss-mini/<id>/`, or `/tmp/kiss-mini/<id>/` with no
`TMPDIR` (confirmed: mods/kiss-mini/register.tsx:42-46, 812-814). The id is the date and time, `MMDD-HHMMSS`; the mod takes UTC and adds `-2` when the id is taken
(confirmed: mods/kiss-mini/register.tsx:1032-1038, skills/kiss-mini/SKILL.md:55).

| File | Holds | Written by | Evidence |
|---|---|---|---|
| `brief.md` | The worker's brief, at most 1,500 characters | The session, only without the mod | (confirmed: skills/kiss-mini/SKILL.md:63-64) |
| `task.md` | The task's whole text, only when the mod cut the brief | The mod | (confirmed: mods/kiss-mini/register.tsx:376-390, 830) |
| `seed.md` | CodeGraph's output on the task's words, only when the checkout has an index | The mod | (confirmed: mods/kiss-mini/register.tsx:392-412) |
| `report.md` | The worker's whole last message | The mod; without it, the session | (confirmed: mods/kiss-mini/register.tsx:571-572, 609-610, skills/kiss-mini/SKILL.md:73) |
| `scratch/` | The worker's copies for mutants and tests | The worker | (confirmed: skills/kiss-mini/references/handoff.md:102-104) |

The mod keeps the folder, and the task's key, while the task still holds a worktree or an undelivered branch, and for 7 days after it
ended or was delivered (confirmed: mods/kiss-mini/register.tsx:19, 486-492, 894-895). Without the mod, a merge or a discard removes only `scratch/` (confirmed: skills/kiss-mini/SKILL.md:92-93).

## The design, clean-up and PDF folders

| File | Form | Evidence |
|---|---|---|
| `.kiss/design/<name>/brief.md` | Product, users, problem, what done looks like, hard limits, glossary | (confirmed: skills/kiss-system-design/references/map.md:65-67) |
| `.kiss/design/<name>/map.md` | Destination, Notes, Decisions so far, Open decisions, Not yet clear, Out of scope | (confirmed: skills/kiss-system-design/references/map.md:24-46) |
| `.kiss/design/<name>/decisions/<nn>-<slug>.md` | Type, status and blockers, then Question, Answer, Rejected options | (confirmed: skills/kiss-system-design/references/map.md:48-63) |
| `.kiss/clean/<YYYY-MM-DD>.md` | The skipped parts, then a table: kind, where, evidence, strength, build, hot. `rank.py` never replaces a file: a second list of a day gets `-2`. Its input is a temporary JSON file outside the repo | (confirmed: skills/kiss-code-clean/scripts/rank.py:27-34, 71-78, skills/kiss-code-clean/SKILL.md:70-73) |
| `.kiss/docs-build/<name>/` | Every build file of one PDF; the PDF itself goes to `docs/pdf/<kind>/` | (confirmed: skills/kiss-docs/references/pdf.md:20-22, 42-43) |

## The mod's store

The Claude Code mod keeps its tasks in the plugin store (`$.store`), which all sessions of the machine share
(confirmed: mods/kiss-mini/register.tsx:1-2). KISS installed and KISS loaded with `--plugin-dir` each have their own store (confirmed: mods/kiss-mini/register.tsx:843-846). Times are in
milliseconds (confirmed: mods/kiss-mini/register.tsx:19-24). The band and the pane draw from a copy of the tasks that each session refreshes (confirmed: mods/kiss-mini/register.tsx:31-32, 454-457).

| Key | Value | Removed | Evidence |
|---|---|---|---|
| `kiss-mini/task/<id>` | One `Task` (below) | With the task's folder, after 7 days | (confirmed: mods/kiss-mini/register.tsx:10, 35, 486-492) |
| `kiss-mini/host` | `{sessionId, beat}`: the background host that new tasks go to, and its last beat (one per minute) | By a host whose own folder is gone | (confirmed: mods/kiss-mini/register.tsx:11, 860-864, 1017-1030, 1074-1078) |
| `kiss-mini/beat/<sessionId>` | `{sessionId, beat}`: one per host | When the beat is 3 minutes old, or its host's folder is gone | (confirmed: mods/kiss-mini/register.tsx:12-13, 90, 758-762, 1021-1028) |

### The fields of a Task

| Field | Form | Meaning | Evidence |
|---|---|---|---|
| `id` | text | The task's id | (confirmed: mods/kiss-mini/types.d.ts:7, mods/kiss-mini/register.tsx:1032-1038) |
| `kind` | `question`, `code`, `bug`, `watch` | The kind of task | (confirmed: mods/kiss-mini/types.d.ts:8) |
| `title` | text | The task's words, or the title of a hand-off | (confirmed: mods/kiss-mini/types.d.ts:44, mods/kiss-mini/register.tsx:1102, 1145) |
| `brief` | text | A hand-off's own brief; absent for your `/kiss-mini` | (confirmed: mods/kiss-mini/types.d.ts:38-39) |
| `now` | true | `--now`: the worker skips its three checks | (confirmed: mods/kiss-mini/types.d.ts:40-41) |
| `return` | true or false | The report goes back to the sender as one message | (confirmed: mods/kiss-mini/types.d.ts:42-43) |
| `sender`, `cwd` | session id, path | The session that asked, and its folder | (confirmed: mods/kiss-mini/types.d.ts:45-46, mods/kiss-mini/register.tsx:1101-1102) |
| `key` | random UUID | An answer or a stop must carry it | (confirmed: mods/kiss-mini/types.d.ts:22-23, mods/kiss-mini/register.tsx:1102, 1216-1223) |
| `state` | `working`, `waiting for you`, `ready`, `watching`, `done`, `failed` | Where the task is | (confirmed: mods/kiss-mini/types.d.ts:3, 47) |
| `wait` | `permission` | It waits for a permission in the host session, not for an answer | (confirmed: mods/kiss-mini/types.d.ts:34-35) |
| `started`, `finished` | time | When you asked; when the report or the stop came | (confirmed: mods/kiss-mini/types.d.ts:48-49, mods/kiss-mini/register.tsx:554, 613) |
| `claimed` | time | The start of the worker's 90 minutes; it starts again after a wait | (confirmed: mods/kiss-mini/types.d.ts:24-25, mods/kiss-mini/register.tsx:599, 723, 826-829) |
| `host`, `agentId` | ids | The host session and the worker | (confirmed: mods/kiss-mini/types.d.ts:52-53, mods/kiss-mini/register.tsx:796, 838-840) |
| `made` | true | Its worktree is made | (confirmed: mods/kiss-mini/types.d.ts:32-33) |
| `step`, `total` | numbers | The worker's progress, step n of m | (confirmed: mods/kiss-mini/types.d.ts:16-18, mods/kiss-mini/register.tsx:1156-1162) |
| `lastTool`, `calls` | text, list of 5 | The worker's last tool calls, 100 characters each | (confirmed: mods/kiss-mini/types.d.ts:19-20, mods/kiss-mini/register.tsx:1196-1203) |
| `status` | text | A worker's one-line status, or a watch's last result | (confirmed: mods/kiss-mini/types.d.ts:12, mods/kiss-mini/register.tsx:781, 743) |
| `statusAt` | time | When a new status line was last asked for | (confirmed: mods/kiss-mini/types.d.ts:21, mods/kiss-mini/register.tsx:1201-1206) |
| `watch`, `target` | `pr`, `run` or `test`; text | What a watch checks: a number, an id or a command | (confirmed: mods/kiss-mini/types.d.ts:9-11, mods/kiss-mini/register.tsx:494-498) |
| `next`, `every` | time, milliseconds | The next check, and the gap between checks | (confirmed: mods/kiss-mini/types.d.ts:13-14, mods/kiss-mini/register.tsx:731-743) |
| `changes`, `seen` | numbers | The changes a watch saw, and those the sender was told of | (confirmed: mods/kiss-mini/types.d.ts:15, 36-37, mods/kiss-mini/register.tsx:461-464) |
| `stopped` | true | Stopped by you, the time limit or a failed start | (confirmed: mods/kiss-mini/types.d.ts:26-27) |
| `sentBack` | true | The report went back to the worker once | (confirmed: mods/kiss-mini/types.d.ts:28-29) |
| `late` | true | The report that came after a stop is saved | (confirmed: mods/kiss-mini/types.d.ts:30-31) |
| `report` | text | The summary (600 characters), or the reason of the stop | (confirmed: mods/kiss-mini/types.d.ts:54, mods/kiss-mini/register.tsx:85, 554, 613) |
| `folder`, `log` | paths | `T`, and its `report.md` | (confirmed: mods/kiss-mini/types.d.ts:55-57, mods/kiss-mini/register.tsx:609-613) |
| `notified`, `rmToasted` | true | Its end, or a failed folder removal, was shown once | (confirmed: mods/kiss-mini/types.d.ts:58-60, mods/kiss-mini/register.tsx:465-466, 479-482) |
| `repo`, `base`, `branch`, `worktree` | paths, names | A code task's main checkout, base branch, `mini/<id>` branch and worktree | (confirmed: mods/kiss-mini/types.d.ts:61-64, 75-77, mods/kiss-mini/register.tsx:58-63, 1117) |
| `diff`, `ahead`, `head` | text, number, sha | At the report: the change's size, its commits, its last commit | (confirmed: mods/kiss-mini/types.d.ts:65-69, mods/kiss-mini/register.tsx:618-622) |
| `tests`, `pr` | text | The report's `Tests:` line, and its pull request body | (confirmed: mods/kiss-mini/types.d.ts:70-71, mods/kiss-mini/register.tsx:623-624) |
| `busy` | `merge`, `push`, `pr`, `discard` | A delivery under way | (confirmed: mods/kiss-mini/types.d.ts:1, 73-74, mods/kiss-mini/register.tsx:935) |
| `delivered`, `deliveredAt` | the same words; time | How and when it was delivered. A press then drops `pr`, `diff` and `tests` | (confirmed: mods/kiss-mini/types.d.ts:50-51, 72, mods/kiss-mini/register.tsx:1009-1010) |

## kiss-dream's private folder

`~/.cache/kiss-dream/<project>@<YYYYMMDD-HHMMSS>/`, mode 700; `XDG_CACHE_HOME` moves `~/.cache`. `<project>` is the name of the folder
that holds the memory folder (confirmed: skills/kiss-dream/scripts/guard.py:25-30, 44-57).

| Part | Holds | Evidence |
|---|---|---|
| `first/` | The memory folder at the start, for the loss check | (confirmed: skills/kiss-dream/scripts/guard.py:54, skills/kiss-dream/SKILL.md:59) |
| `expected/` | The memory folder as this run left it; a difference stops a write | (confirmed: skills/kiss-dream/scripts/guard.py:90-118) |
| `drafts/` | The new notes and the new index, before the write | (confirmed: skills/kiss-dream/scripts/guard.py:56, skills/kiss-dream/SKILL.md:62-63) |
| `copy-2/`, `copy-3/` | A new copy after another session changed a note | (confirmed: skills/kiss-dream/scripts/guard.py:167-176) |
| `recall.md` | The recall questions with their true answers | (confirmed: skills/kiss-dream/SKILL.md:59-62) |
| The agentmemory backup | The answer of `GET /agentmemory/memories`; a copy goes to `~/.agentmemory/backups/memories-<date>-before-<repo>-tidy.json` | (confirmed: skills/kiss-dream/SKILL.md:91-94) |

It changes the memory folder (`~/.claude/projects/*<repo>*/memory/` on Claude Code) only through `guard.py`
(confirmed: skills/kiss-dream/SKILL.md:17-27). It reads the lock `.consolidate-lock` there and never writes or removes it (confirmed: skills/kiss-dream/scripts/guard.py:15-18, 60-79). The memory gate holds
the form of a note: `name`, `description` and `type` in the front matter, one index line, no secret (confirmed: skills/kiss-dream/scripts/check_memory.py:7-12). Old notes,
old transcripts and this folder go to a dated folder in the Trash, never to `rm -rf` (confirmed: skills/kiss-dream/SKILL.md:14-15, 103-108, 113-117).

## Files outside .kiss/ that KISS changes

| File | What KISS writes | Backup first? | Evidence |
|---|---|---|---|
| `~/.claude/settings.json` | `env.KISS_FEEDBACK` (`kiss-doctor feedback`); `mcp__codegraph__*` in `permissions.allow` (`kiss-doctor setup`) | Yes, when the file exists | (confirmed: skills/kiss-doctor/scripts/doctor.py:434-435, 475-483, 509-524, 722-729) |
| `~/.claude/rules/kiss.md` | A copy of `rules/codegraph.md` | Yes, when the old copy differs | (confirmed: skills/kiss-doctor/scripts/doctor.py:278-288, 831-837) |
| `~/.claude/CLAUDE.md`, or the file that holds the rule | Its CodeGraph section is moved out or replaced | Yes | (confirmed: skills/kiss-doctor/scripts/doctor.py:256-275, 291-312, 831-847) |
| `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md` | The rule appended, or its old section replaced | No for an append; yes for a replace | (confirmed: skills/kiss-doctor/scripts/doctor.py:107-127, 256-275, 716-721, 867-870) |
| `~/.local/bin/cgcallers` | A copy of `cgcallers.py` | No | (confirmed: skills/kiss-doctor/scripts/doctor.py:568-570, 736-740, 827) |
| `<repo>/.git/info/exclude` | The ignore line of a `.kiss/` folder, appended | No | (confirmed: mods/kiss-mini/register.tsx:65-76, skills/kiss-mini/SKILL.md:57-60) |
| `<repo>/.codegraph/` | CodeGraph's index: `codegraph init` and `sync` write it | No: CodeGraph can build it again | (confirmed: skills/kiss-doctor/scripts/doctor.py:571-572, skills/kiss-harness/SKILL.md:97) |
| `.kiss/leak-words.txt` of the KISS repo | The private words for `tools/leak_scan.py`: one pattern per line, `#` starts a comment. The owner writes it; only the scan reads it | Keep it, and never commit it: without it the scan refuses | (confirmed: tools/leak_scan.py:11-12, 32-53) |
| `bench/results/<experiment>/` of the KISS repo | The benchmark's raw logs, diffs and grades. They hold paths of the computer, so git ignores them | Keep it: `report` and `publish` read it | (confirmed: bench/bench.py:22, .gitignore) |
| `bench/report/result.md` of the KISS repo | The benchmark's public averages: names and numbers only | Git holds it | (confirmed: bench/bench.py:414-454) |
| `<repo>/tools/check_docs.py` | The docs gate, your own copy; its `CONFIG` stays yours | Git holds it | (confirmed: skills/kiss-housekeeping/SKILL.md:85, 112) |
| `inventory.json` | kiss-housekeeping's list of the Markdown files, in the folder the command runs in; you may delete it after the run | No | (confirmed: skills/kiss-housekeeping/SKILL.md:40) |
| `<repo>/docs/` and the root pages | The pages of `kiss-docs` and `kiss-housekeeping`; their homes are in [the docs standard](../../skills/kiss-housekeeping/standard.md) | Git holds them | (confirmed: skills/kiss-docs/SKILL.md:29-32) |

A backup is a whole copy beside the file, `<file>.kiss-backup-<YYYYMMDD-HHMMSS>`, with `-2` for a second one in the same second
(confirmed: skills/kiss-doctor/scripts/doctor.py:496-506). `CLAUDE_CONFIG_DIR`, `CODEX_HOME` and `KISS_BIN` move these files ([settings](settings.md)). An agent's own install
commands write its plugin and MCP files, not KISS (confirmed: skills/kiss-doctor/scripts/doctor.py:594-622).

## Files KISS only reads

| File | Read by | For | Evidence |
|---|---|---|---|
| `~/.claude/projects/*/<session>.jsonl`, and `agent-<id>.jsonl` with `agent-<id>.meta.json` under it | `metrics.py`; `kiss-dream` moves old ones to the Trash | Tokens, tool calls, an agent's last message | (confirmed: skills/kiss-harness/scripts/metrics.py:25-30, 136-150, skills/kiss-dream/SKILL.md:103-108) |
| The version folders beside the running KISS | `prompt.py` | A newer installed KISS | (confirmed: skills/kiss-harness/scripts/prompt.py:155-175) |
| Each agent's instructions, plugin list and skill folders | `kiss-doctor` | The CodeGraph rule and the skills | (confirmed: skills/kiss-doctor/scripts/doctor.py:97-127) |
| `.zshrc` and the other shell profiles, the project's `.claude/` settings, `~/.gemini/settings.json` | `kiss-doctor` | Where the feedback mode is set; CodeGraph's MCP server | (confirmed: skills/kiss-doctor/scripts/doctor.py:404-409, 431-466) |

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

- A hand-off brief and a feedback block must hold no secret (confirmed: skills/kiss-mini/references/handoff.md:50, rules/feedback.md:20-22).
- A reviewer writes a test token to a file in `SCR` and prints only its path, so `.kiss/scratch/` can hold test tokens
  (confirmed: skills/kiss-harness/templates/reviewer.md:3). The facts file names the test accounts and how to sign in (confirmed: skills/kiss-harness/templates/project.md:42-46).
- `calls.jsonl` keeps each Bash command whole, and the mod's store keeps the start of a worker's last 5 calls, so a secret typed
  into a command is saved there (inferred: skills/kiss-harness/scripts/metrics.py:60, 463-464, mods/kiss-mini/register.tsx:1196-1203).
- A backup of `settings.json` holds every value of that file, also a secret in its `env` (inferred: skills/kiss-doctor/scripts/doctor.py:496-506).
- kiss-dream's folder holds the old notes, secrets too, until the Trash; the memory gate fails a new note with a secret
  (confirmed: skills/kiss-dream/SKILL.md:113-114, skills/kiss-dream/scripts/check_memory.py:20-22, 60-62).
- A task's `key` is a random value for the mod's own messages, not a login (confirmed: mods/kiss-mini/register.tsx:1216-1217).
- `proof.py` records only the host, owner and name of the repo, because its address can hold a token (confirmed: skills/kiss-harness/scripts/proof.py:113-120, 275-276).

## Open questions

- Where does Claude Code keep the plugin store on disk, and how does a user clear it? (not confirmed: the mod only calls `$.store`)
- Should a step remove `.kiss/scratch/<run>/` after the close? None does (inferred: skills/kiss-harness/references/close.md:73-77).
- The hand-off page says that `T` holds `brief.md`, and the `status` word without the mod lists only folders that have one. The mod
  writes no `brief.md`: which one is right? (confirmed: skills/kiss-mini/references/handoff.md:7, skills/kiss-mini/SKILL.md:85-86, mods/kiss-mini/register.tsx:824-836)