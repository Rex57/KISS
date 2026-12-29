# KISS: functional specification

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 6543a6bfa384.
IDs: REQ-1 to REQ-79, KEEP-1 to KEEP-13; shared with none.

This page says what KISS does for the person who uses it. The words are in the [glossary](glossary.md). Every command and option is in [commands.md](commands.md), every file KISS writes is in [data.md](data.md), and every setting is in [settings.md](settings.md). How the parts fit is in [ARCHITECTURE.md](../../ARCHITECTURE.md).

## Summary

- KISS is a plugin for four coding agents: Claude Code, Codex, Gemini CLI and Antigravity. It has eight skills and one optional feedback mode. (confirmed: skills/kiss-doctor/scripts/doctor.py:27, .claude-plugin/plugin.json:2-4, .codex-plugin/plugin.json:19, gemini-extension.json:1-4, .antigravity-plugin/plugin.json:2-6, rules/feedback.md:7-8)
- The main skill, kiss-harness, builds a feature from a spec and tickets. One implementer builds, or two when the tickets do not depend on each other. A reviewer uses the running product, and each fix goes back to the implementer that built the code. (confirmed: skills/kiss-harness/SKILL.md:9-12, 88-89, 161-179, 195-197)
- The other skills plan a product, do side tasks, write and clean up docs, tidy an agent's memory, list code to clean up, and check the device. (confirmed: skills/kiss-system-design/SKILL.md:10-12, skills/kiss-mini/SKILL.md:10-12, skills/kiss-docs/SKILL.md:10-13, skills/kiss-housekeeping/SKILL.md:9, skills/kiss-dream/SKILL.md:9-15, skills/kiss-code-clean/SKILL.md:10-12, skills/kiss-doctor/SKILL.md:10-11)
- The owner decides. A choice that is costly to undo is a question, and each fixed checkpoint waits for the owner's go. (confirmed: skills/kiss-harness/SKILL.md:227-244, 254)
- What must stay: no push without a yes, checks in scripts for the risky steps, and a run that works with a skill missing. (confirmed: skills/kiss-harness/SKILL.md:33-35, 238-242, skills/kiss-harness/scripts/proof.py:194-218, skills/kiss-harness/scripts/metrics.py:655-691, skills/kiss-dream/scripts/guard.py:98-107)

## Users and journeys

The owner is the person who runs the agent. The other users act for the owner or read what KISS writes.

| User | Goal | Journey (steps) | Evidence |
|---|---|---|---|
| Owner | Build a feature | Ask for it "with the harness", answer the questions, approve the tickets, wait for the build, review and fixes, read the merge gate, say "merge" | (confirmed: skills/kiss-harness/SKILL.md:3, 57-97, 238-242) |
| Owner | Plan a product too big for one run | Start kiss-system-design, agree on the brief, settle one decision at a time, approve the design page and the run plan, start each run | (confirmed: skills/kiss-system-design/SKILL.md:21-73) |
| Owner | Get a side task done | Type `/kiss-mini <task>`, go on with the main work, open the pane, answer a question if there is one, press a delivery button | (confirmed: mods/kiss-mini/register.tsx:1086-1118, 1290-1338) |
| Owner | Set up a device | Run `kiss-doctor setup`, read the plan, answer with numbers, do the steps by hand, start a new session | (confirmed: skills/kiss-doctor/SKILL.md:19-34, skills/kiss-doctor/scripts/doctor.py:695-730) |
| Owner | Write or clean up docs | Start kiss-docs with a word, or ask to "clean up the docs"; answer the questions; correct the pages | (confirmed: skills/kiss-docs/SKILL.md:15-27, 125-134, skills/kiss-housekeeping/SKILL.md:11-14, 46-55) |
| Owner | Tidy an agent's memory | Say "tidy up memory", wait, read the report, decide the notes that wait | (confirmed: skills/kiss-dream/SKILL.md:12-13, 101-108) |
| Owner | Find code to clean up | Start kiss-code-clean, read the ranked list, pick lines; each pick becomes a run or a side task | (confirmed: skills/kiss-code-clean/SKILL.md:27-73) |
| An agent session | Hand off work outside its tickets | Call the hand-off tool with a brief, go on, get one report as a message | (confirmed: skills/kiss-harness/references/side-tasks.md:3-14, mods/kiss-mini/register.tsx:1125-1150) |
| KISS maintainer | Get feedback | The owner turns the feedback mode on, reads the block, then posts it with the issue form | (confirmed: rules/feedback.md:10-29, .github/ISSUE_TEMPLATE/kiss-feedback.md:1-9) |

```mermaid
flowchart LR
  Q[Questions and spec] --> G1{Tickets gate}
  G1 -- yes --> B[Build ticket by ticket]
  B --> V[Review in the running product]
  V --> S{A finding to fix?}
  S -- yes --> F[Fix round and recheck]
  F --> S
  S -- no --> K[Docs and full check]
  K --> G2{Merge gate}
  G2 -- merge --> M[Tested merge, clean-up]
  M --> G3{Push gate}
```

Figure: a kiss-harness run goes from the questions to the merge, and it stops for the owner at each gate; the first row of the table and "The gates of a run" hold the same steps.

## Screens and fields

KISS has no window of its own. These are the surfaces a user meets.

### How each skill starts

The exact form for each agent is in [commands.md](commands.md).

| Skill | What starts it | Can the agent start it alone? | Evidence |
|---|---|---|---|
| kiss-harness | `build <feature> with the harness`, "with KISS", "harness run" | yes, when the request asks for it | (confirmed: skills/kiss-harness/SKILL.md:1-5) |
| kiss-mini | `/kiss-mini` with a task, `ask`, `watch`, `stop`, `status` or nothing; "mini task" | yes | (confirmed: skills/kiss-mini/SKILL.md:1-6, 33-44, mods/kiss-mini/register.tsx:1086-1121) |
| kiss-housekeeping | "clean up the docs", "housekeeping", "docs gate", "make our CLAUDE.md better" | yes | (confirmed: skills/kiss-housekeeping/SKILL.md:1-5) |
| kiss-dream | "tidy up memory" | yes; it shows the plan first unless the words are these or its command | (confirmed: skills/kiss-dream/SKILL.md:1-5, 12-13) |
| kiss-doctor | its command, with nothing, agent names, `setup` or `feedback on` and `off` | no | (confirmed: skills/kiss-doctor/SKILL.md:1-6, 13, 19, 38-39) |
| kiss-docs | its command, with `brief`, `fsd`, `design`, `all`, `back-fill` or `pdf` and a name | no | (confirmed: skills/kiss-docs/SKILL.md:1-6, 15-27) |
| kiss-system-design | its command, with a design's name to continue it | no | (confirmed: skills/kiss-system-design/SKILL.md:1-6, 14-19) |
| kiss-code-clean | its command, with a folder to limit it | no | (confirmed: skills/kiss-code-clean/SKILL.md:1-6, 10-12) |

### A question of a run

| Field | Type | Required | Rules | Example | Evidence |
|---|---|---|---|---|---|
| Number | text | yes | REQ-3 | `D4`, in one sequence for the run | (confirmed: skills/kiss-harness/references/spec-and-tickets.md:13-15) |
| Question | text | yes | REQ-3 | Which store holds the shares? | (confirmed: skills/kiss-harness/SKILL.md:232-234) |
| Recommended answer | text | yes | "yes" accepts it | The table that has the lists | (confirmed: skills/kiss-harness/references/spec-and-tickets.md:13-15) |
| Recorded answer | text | yes | REQ-3 | `D4. <question>: <answer> (owner)` | (confirmed: skills/kiss-harness/references/spec-and-tickets.md:24-25) |

### The gates of a run

A gate has a name and no number. It is one message with what is ready, the evidence and the word that passes it. (confirmed: skills/kiss-harness/SKILL.md:238-242)

| Gate | When it opens | What the owner decides | Evidence |
|---|---|---|---|
| Tickets | before the build | the breakdown, one or two implementers with the minutes saved, the defaults taken, the offer of a CI proof (once per project) and, with a CI proof, the test pushes | (confirmed: skills/kiss-harness/SKILL.md:92-97, skills/kiss-harness/references/remote-proof.md:38-40) |
| More turns | after 3 continue messages to the implementer with no new ticket passed | go on or stop | (confirmed: skills/kiss-harness/SKILL.md:128-130, 238-239) |
| More fix rounds | past the cap of REQ-15 | one more round, or leave the finding | (confirmed: skills/kiss-harness/SKILL.md:209-214) |
| Budget | past the time budget, before the next round | a new budget | (confirmed: skills/kiss-harness/references/clock.md:25-26) |
| Merge | after the full check passed | "merge", the look-back lines, the items to fix first | (confirmed: skills/kiss-harness/references/close.md:37-43, skills/kiss-harness/SKILL.md:240-242) |
| Push, pull request | when a write to a remote is wanted | yes or no | (confirmed: skills/kiss-harness/references/close.md:42-43) |
| Tag, release | after the merge | yes or no, with the work still planned for that version named | (confirmed: skills/kiss-harness/references/close.md:82-84) |

### The /kiss-mini pane (Claude Code)

`/kiss-mini` alone opens it. It lists the tasks that wait for the owner first, then the working, ready and watched ones, then the last 10 ended ones. With no task it says "No kiss-mini tasks." (confirmed: mods/kiss-mini/register.tsx:28-29, 1091-1094, 1290-1307)

| Field | Type | When it shows | Rules | Example | Evidence |
|---|---|---|---|---|---|
| Task line | text | always | id, kind, state, title, step, age | `1102-143005 code working: fix add · step 2 of 5 · 4m` | (confirmed: mods/kiss-mini/register.tsx:1301-1310) |
| Summary | text | when the task has a report | REQ-36 | the worker's summary | (confirmed: mods/kiss-mini/register.tsx:1311) |
| Full text | path | an ended task with a saved report | REQ-36 | `full text: <path>` | (confirmed: mods/kiss-mini/register.tsx:1312) |
| Slot line | text | a task that no worker has yet | REQ-30 | `waits for a slot` | (confirmed: mods/kiss-mini/register.tsx:1313) |
| Status and last call | text | a task that works | a small model writes the status, at most every 30 seconds | one short line, then the last tool call | (confirmed: mods/kiss-mini/register.tsx:24, 769-779, 1314-1315) |
| Permission line | text | a worker waits for a permission | REQ-35 | `waits for a permission in the host session: claude attach <id>` | (confirmed: mods/kiss-mini/register.tsx:1316-1318) |
| Answer box | text, with Send | a worker waits for an answer; not on mobile | REQ-35 | placeholder `your answer` | (confirmed: mods/kiss-mini/register.tsx:1292-1293, 1322-1324) |
| Change | text | a ready code task | REQ-37 | the branch, its base and the size of the diff | (confirmed: mods/kiss-mini/register.tsx:1325) |
| Tests | text | a ready code task | REQ-37 | `tests: python3 -m pytest: 3 passed` | (confirmed: mods/kiss-mini/register.tsx:1326, mods/kiss-mini/host.test.tsx:127-132) |

| Button | Shows on | What a press does | Evidence |
|---|---|---|---|
| Merge into the base | a ready task of the owner's own | REQ-34; then a clean worktree goes, and one with uncommitted files, or that git cannot read, stays | (confirmed: mods/kiss-mini/register.tsx:888-896, 966-977, 986-998) |
| Push | a ready task of the owner's own | pushes the branch to `origin`; opens no pull request; then the worktree goes or stays as after a merge | (confirmed: mods/kiss-mini/register.tsx:978-980, 986-998, mods/kiss-mini/host.test.tsx:229) |
| Draft PR | a ready task of the owner's own | pushes, then opens a draft pull request with the report's text; then the worktree goes or stays as after a merge | (confirmed: mods/kiss-mini/register.tsx:978-984, 986-998, mods/kiss-mini/host.test.tsx:216) |
| Discard | each code or bug task that is not working and still holds a worktree or a branch | removes the worktree and deletes the branch | (confirmed: mods/kiss-mini/register.tsx:890-896, 999-1004, mods/kiss-mini/host.test.tsx:136, 241) |

A task that a run handed off shows only Discard, because the run merges it. (confirmed: mods/kiss-mini/register.tsx:893-896, mods/kiss-mini/tasks.test.tsx:714, skills/kiss-harness/references/side-tasks.md:12-14)

```mermaid
stateDiagram-v2
  [*] --> working
  [*] --> watching
  working --> waiting_for_you: a question or a permission
  waiting_for_you --> working: answered
  working --> ready: a change with commits
  working --> done: an answer, or no commit
  working --> failed: failed, stopped or timed out
  waiting_for_you --> failed: stopped
  ready --> done: delivered or merged
  watching --> done: passed, merged, closed or expired
  watching --> failed: the check failed
  failed --> done: Discard
```

Figure: the states of a kiss-mini task; the table below holds each one.

| State | Means | Evidence |
|---|---|---|
| working | a worker has the task, or the task waits for a slot | (confirmed: mods/kiss-mini/register.tsx:1313, 1342-1347) |
| waiting for you | the worker asked a question, or waits for a permission | (confirmed: skills/kiss-mini/references/handoff.md:12-13, mods/kiss-mini/register.tsx:578-589) |
| ready | a code or bug task has commits to deliver | (confirmed: mods/kiss-mini/register.tsx:621-624, skills/kiss-mini/references/handoff.md:12-13) |
| watching | a watch goes on | (confirmed: mods/kiss-mini/register.tsx:1104-1106, 721-739) |
| done | an answer came, a branch was delivered or found merged, a task was discarded, or a watch ended well or expired | (confirmed: mods/kiss-mini/register.tsx:502, 510-512, 715, 721-723, 1006) |
| failed | the worker failed, was stopped or lost its session, or the watched check failed | (confirmed: mods/kiss-mini/register.tsx:502, 512, 546-551, 719, 765) |

### The band and the toasts (Claude Code)

The band stands above the prompt. It shows the count of each open state, for example `kiss-mini: 1 waiting for you · 2 working`, and a press opens the pane. It draws nothing when no task is open. (confirmed: mods/kiss-mini/register.tsx:1340-1359, mods/kiss-mini/host.test.tsx:109, mods/kiss-mini/tasks.test.tsx:138)

A toast tells the session that started the task when it is done, ready, waiting or failed, and when a watched status changes. (confirmed: mods/kiss-mini/register.tsx:15, 450-465, mods/kiss-mini/host.test.tsx:5)

### The doctor's report and setup plan

| Part | Field | Example | Rules | Evidence |
|---|---|---|---|---|
| Report line | level, agent or `device`, what was checked, fix | `FAIL  device       codegraph: not on PATH  [fix: README "Tools you need"]` | REQ-40 | (confirmed: skills/kiss-doctor/scripts/doctor.py:1891, skills/kiss-doctor/scripts/doctor.py:381-382) |
| Report line | feedback mode, and where it is set | `feedback mode: off (set nowhere)` | REQ-68 | (confirmed: skills/kiss-doctor/scripts/doctor.py:493-496) |
| Report end | the count of each level | `1 FAIL, 2 WARN, 3 INFO, 20 OK (claude)` | REQ-40 | (confirmed: skills/kiss-doctor/scripts/doctor.py:1892-1893) |
| Plan head | system, shell, package manager, agents, repo | `KISS setup on macos (zsh), package manager: brew` | REQ-41 | (confirmed: skills/kiss-doctor/scripts/doctor.py:695-698) |
| Plan item | number, name, agent, command, source, changes | `1. CodeGraph (device)` | REQ-41 | (confirmed: skills/kiss-doctor/scripts/doctor.py:699-702) |
| Plan end | steps by hand, links to optional tools, plan id, the answer to give | `Answer all, none, or the numbers to install` | REQ-42, REQ-44 | (confirmed: skills/kiss-doctor/scripts/doctor.py:705-730) |

### The feedback block

The skill's last message ends with it, only when the feedback mode is on. (confirmed: rules/feedback.md:7-11)

| Field | Type | Required | Rules | Example | Evidence |
|---|---|---|---|---|---|
| Skill | text | yes | the skill, or the outer skill "with" the inner one | `Skill: kiss-doctor, KISS 3.1.0` | (confirmed: rules/feedback.md:15, 30-33) |
| Numbers | text | yes | the metrics line of a kiss-harness run, with no run name and no path; else "none"; REQ-69 | `Numbers: none` | (confirmed: rules/feedback.md:16) |
| What went wrong or was unclear | list | yes | "nothing" when all went as the skill says; REQ-69 | one line each | (confirmed: rules/feedback.md:17-18) |
| Proposed changes | list | yes | a KISS file, a line and the new text, or "none"; REQ-69 | `skills/kiss-doctor/SKILL.md, line 46: <text>` | (confirmed: rules/feedback.md:19-24) |

### Reports of the other skills

| Skill | What the owner gets at the end | Evidence |
|---|---|---|
| kiss-dream | a table with one row per step (step, met, reason) as its first lines, then the counts before and after, and the notes that wait for the owner | (confirmed: skills/kiss-dream/SKILL.md:101-108) |
| kiss-housekeeping | for a full clean-up, one line per step, met or not met with the reason, then the results: the inventory and the gate before and after, the tests and the routing test | (confirmed: skills/kiss-housekeeping/SKILL.md:92-93) |
| kiss-code-clean | the saved list with number, kind, place, evidence, strength, the build it needs and a hot-spot mark | (confirmed: skills/kiss-code-clean/SKILL.md:56-71, skills/kiss-code-clean/scripts/rank.py:27-34) |
| kiss-docs | the path of each page written, and each missing tool with its install command | (confirmed: skills/kiss-docs/SKILL.md:133-134) |
| kiss-system-design | a design page and a run plan, each with the owner's yes | (confirmed: skills/kiss-system-design/SKILL.md:56-73) |

## Rules

Two kinds of rule are below. A script or the mod holds some of them, and its selftest or the mod's tests check them. The skill text holds the others, so only a real run shows them (inferred: the repo's only tests are the scripts' `--selftest` forms and the test files of mods/kiss-mini). How to run the tests is in [run-the-tests.md](../operations/run-the-tests.md). The rules that hold inside the code are in [SPEC.md](../../SPEC.md).

### kiss-harness: before the build

- **REQ-1** In a folder that is not a git repo, the run asks before it makes one. Acceptance: given a plain folder, when the owner says no, then no `.git` folder is there and the run stops. (confirmed: skills/kiss-harness/SKILL.md:39-41)
- **REQ-2** The first run in a project drafts the facts file `.kiss/project.md` from the repo and asks only about the gaps. Acceptance: given a repo with a README and tests, when the first run starts, then the file holds their commands, and a command that did not run yet ends with `(draft)`. (confirmed: skills/kiss-harness/SKILL.md:42-46)
- **REQ-3** Only a choice that is costly to undo becomes a question. It has a number `D<n>` and a recommended answer. A choice that is cheap to undo takes the recommended answer, and the tickets gate shows it. Acceptance: given an answered round, when the run's `decisions.md` is read, then it holds one `D<n>` line per question and one with `(default)` per cheap choice. (confirmed: skills/kiss-harness/SKILL.md:92, 232-237, skills/kiss-harness/references/spec-and-tickets.md:13-15, 24-25)
- **REQ-4** In a run that adds a feature, the run asks once whether to look at how other projects build it. The research only reads, and it never clones or runs their code. Acceptance: given a no, when the run goes on, then there is no `prior-art.md` in the run folder. (confirmed: skills/kiss-harness/SKILL.md:69-77)
- **REQ-5** Each ticket has at least one acceptance line, and it starts as not passed. A line that only the reviewer can check starts with `(reviewer) `. Acceptance: given a ticket with no acceptance line, when `tickets.py check` runs, then it exits 1 and names the ticket. (confirmed: skills/kiss-harness/SKILL.md:80-82, skills/kiss-harness/references/spec-and-tickets.md:48-56, skills/kiss-harness/scripts/tickets.py:63-95, 898-905)
- **REQ-6** No build starts before the owner's yes at the tickets gate. Acceptance: given open tickets with no yes, when the run folder is read, then there is no `tickets.orig.json` and no worktree of the run. (confirmed: skills/kiss-harness/SKILL.md:92-103)
- **REQ-7** After the freeze, only the `passes` value of a ticket can change. Acceptance: given a frozen list, when a title changes and `tickets.py check` runs, then it exits 1 with `only passes may`. (confirmed: skills/kiss-harness/scripts/tickets.py:96-104, 433-435)

### kiss-harness: build and review

- **REQ-8** The build is on its own branch in its own worktree. In the main checkout, a run writes only its records, in the git-ignored `.kiss/` folder. Acceptance: given a run that builds, when `git status` runs in the main checkout, then it names no file of the run's change. (confirmed: skills/kiss-harness/SKILL.md:49-51, 98-103, 116-117, skills/kiss-harness/templates/implementer.md:5)
- **REQ-9** Each ticket is one commit. Its record says what it skipped and which risk is left. Acceptance: given a built ticket, when the run's `progress.md` is read, then its entry has a `Skipped:` line and a `Risk:` line. (confirmed: skills/kiss-harness/templates/implementer.md:13)
- **REQ-10** A risky ticket gets its own review at once. No ticket that depends on it starts before that review is done; the other tickets go on, also those of a second implementer. Acceptance: given T-3 that depends on the risky T-2, when `tickets.py continue --review T-2` runs, then T-3 is not in the open list it gives. (confirmed: skills/kiss-harness/SKILL.md:147-153, skills/kiss-harness/scripts/tickets.py:132-139, 375-415)
- **REQ-11** The reviewer did not write the code. It uses the running product (UI, API or CLI) from its own copy, and it reports each issue, small ones too. Acceptance: given a review, when its answer is read, then its `checked` list names what the reviewer ran in the product. (confirmed: skills/kiss-harness/templates/reviewer.md:2-3, 9-12, 23, 27)
- **REQ-12** A finding is always fixed when it is a wrong result, a broken command or link, or a fault in data, security, a guard or an owner rule. Only a low finding with no effect on a user, data or an owner rule goes to the log. Acceptance: given a sorted review, when its sort file is read, then no medium or higher finding is under `log`. (confirmed: skills/kiss-harness/templates/severity.md:8-11)
- **REQ-13** Each fix goes to the implementer that built the code, or to a new one with the handoff. It names a test that failed before and passes now, or the line when no test can show it. Acceptance: given a fix answer, when it is read, then each item has a `test`, a `before` and an `after`. (confirmed: skills/kiss-harness/SKILL.md:125-127, 195-197, skills/kiss-harness/templates/fix.md:4-5, skills/kiss-harness/references/agents.md:14-22)
- **REQ-14** The same reviewer rechecks in the product each critical, high or reproduced finding, and each work item from an owner decision. Acceptance: given a fix round with one high and one low finding, when the recheck answer is read, then it has the high one only. (confirmed: skills/kiss-harness/SKILL.md:201-204, skills/kiss-harness/templates/recheck.md:4-5)
- **REQ-15** A review has at most 2 fix rounds and a run at most 3. Past the cap a gate opens, but not when only low or medium findings are left that touch no guard, data or owner rule. After a recheck, a low finding that touches none of these opens no fix round. Acceptance: given a third round needed in one review for a high finding, when the round before it ends, then the run asks the owner first. (confirmed: skills/kiss-harness/SKILL.md:209-214, skills/kiss-harness/templates/severity.md:14)
- **REQ-16** A run has a time budget: the owner's, or else one computed from the ticket weights and the full check time. Past the budget, the owner is asked before the next round. Acceptance: given 11 tickets of weight 1 and no full check time, when the budget is read, then it is 13,800 seconds. (confirmed: skills/kiss-harness/scripts/prompt.py:53, 89-103, 513-515, skills/kiss-harness/references/clock.md:23-26)
- **REQ-17** On "pause", the run writes its state and the next command into `decisions.md`, and its clock stops. Acceptance: given a pause of 600 seconds, when `prompt.py wait` records it, then the elapsed time does not grow by those 600 seconds. (confirmed: skills/kiss-harness/references/clock.md:3-7, 19-20, skills/kiss-harness/scripts/prompt.py:106-108, 249-258)
- **REQ-73** With no `Models:` line in the facts file, the tickets pick the implementer's model: the next one below the strongest when no ticket is risky, else the strongest. With only one model, every agent gets it. Acceptance: given an agent with two or more models, and a run with no risky ticket and no such line, when the implementer starts, then it is not on the strongest model. (confirmed: skills/kiss-harness/references/agents.md:33-39)
- **REQ-74** The final review of a run with a risky ticket has two reviewers on two models, at the same time. With only one model there is one reviewer. Acceptance: given such a run, when its review ends, then the run folder has `review-<n>.md` and `review-<n>b.md`. (confirmed: skills/kiss-harness/SKILL.md:168-170, skills/kiss-harness/references/agents.md:36-39)
- **REQ-75** After the tickets are written, a script says whether one or two implementers build. It gives a second one only when that saves 20 percent or more of the build weight. Tickets that depend on each other, or that name the same file, are built one after the other. The owner can always choose one. Acceptance: given four tickets of the same weight in two chains of two with no shared file, when `tickets.py plan` runs, then it plans two implementers and names the tickets of each. (confirmed: skills/kiss-harness/scripts/tickets.py:48, 142-207, skills/kiss-harness/SKILL.md:88-89)
- **REQ-76** Two implementers work at the same time, each in its own worktree on its own branch. The controller takes the finished commits of one into the other only while that other one is stopped. A conflict changes no file: the implementer gets it as its first job. Acceptance: given two branches that change the same line, when `tickets.py merge` runs, then it exits 3 and the worktree is as it was. (confirmed: skills/kiss-harness/SKILL.md:98-100, 112-114, 134-145, skills/kiss-harness/scripts/tickets.py:333-372)
- **REQ-77** With two implementers, a reviewer checks the work of each one as soon as it is built. With no `Models:` line, these reviews get the next model below the strongest. After both, the strongest model reviews the whole: it reads all of the change. In the product it checks the parts that both touched, the lines that need both, each fix of the first two reviews and each `(reviewer) ` line. With a risky ticket it checks every line again. Acceptance: given such a run, when its reviews end, then the run folder has `review-l1.md`, `review-l2.md` and `review-1.md`. (confirmed: skills/kiss-harness/SKILL.md:171-185, skills/kiss-harness/references/agents.md:36-39, skills/kiss-harness/scripts/prompt.py:317-372)
- **REQ-78** The heavy tests of all runs on one computer share one queue. The first one starts at once. Another one starts beside it only when the free memory covers its need, the needs of the running ones and 2 GB more, and the load is below the number of cores. A number that is not known means: wait. When a test ends or its process is stopped, its place is free. Acceptance: given a heavy test that runs and a second one with no known need, when the second one starts, then it prints that it waits, and it runs after the first one ends. (confirmed: skills/kiss-harness/scripts/heavy.py:2-19, 140-158, 161-198, 205-227, skills/kiss-harness/SKILL.md:155-160)
- **REQ-79** The tickets gate offers a CI proof once per project. It does so when the facts file has no `Remote proof:` line, the repo has a CI workflow, and the full check takes more than 10 minutes or this computer cannot run two heavy tests side by side. The answer goes into the facts file: always, yes with a question at each run, or no. The build never stops for this question. Acceptance: given a facts file with `Remote proof: none (owner declined)`, when `tickets.py plan` runs, then it prints no offer. (confirmed: skills/kiss-harness/scripts/tickets.py:210-257, skills/kiss-harness/references/remote-proof.md:16-34, skills/kiss-harness/SKILL.md:90-91)
- **REQ-18** A CI proof of a commit runs only when the facts file names a command for it. It needs the owner's yes for the run, or a standing yes for that repo on that host. Acceptance: given `Remote pushes: ask` and no recorded yes, when `proof.py` runs, then it exits 2 and no command runs. (confirmed: skills/kiss-harness/references/remote-proof.md:3-14, 37-65, skills/kiss-harness/scripts/proof.py:194-218, 275-317)
- **REQ-71** A CI proof fails when its command put the commit on a main branch, on a tag or on a branch that the yes does not cover. The result names it, also when the proof was stopped and run again. KISS sees such a push and does not stop it. Acceptance: given a command that pushes the commit to `main` and exits 0, when the proof ends, then its result is a failure that names `main`. (confirmed: skills/kiss-harness/scripts/proof.py:164-191, 314-350, skills/kiss-harness/references/remote-proof.md:42-56)
- **REQ-72** A damaged run record stops each command that reads it. The command names the file and changes nothing. Acceptance: given a `run.json` that is cut off, when `prompt.py wait` runs, then it exits 1 and the file is the same. (confirmed: skills/kiss-harness/scripts/prompt.py:71-86, 249-258, skills/kiss-harness/scripts/tickets.py:942)

### kiss-harness: the close

- **REQ-19** The controller runs the full check itself, at the last commit, after every agent has stopped. The result goes into `decisions.md`. Acceptance: given a closed run, when the file is read, then its last `Full check at` line names the commit that merged. (confirmed: skills/kiss-harness/references/close.md:12-22, 26-30)
- **REQ-20** The run's metrics line is refused when the last full check is not a pass at the head, or when a CI proof is open or failed at the head. Acceptance: given a new commit after the check, when `metrics.py --record` runs, then it stops with `refused` and writes no line. (confirmed: skills/kiss-harness/scripts/metrics.py:655-691, 747-749)
- **REQ-21** The merge gate shows each logged item, each fix that passed the cap and each commit made after the full check. The word "merge" passes it. The facts line `Merge: after a green close` passes it without the ask, but only when no decision is open. Acceptance: given a green close and `Merge: ask`, when the owner has not answered, then the main branch has not moved. (confirmed: skills/kiss-harness/references/close.md:37-43, skills/kiss-harness/SKILL.md:238-242, skills/kiss-harness/templates/project.md:37-38)
- **REQ-22** The merge is built in a temporary worktree. The main branch then moves only by a fast-forward to that tested commit. Acceptance: given a main checkout whose own changes touch the same files, when the fast-forward is refused, then a gate opens and the main branch stays. (confirmed: skills/kiss-harness/references/close.md:44-54)
- **REQ-23** The run removes its own worktree and merged branch with no force. It asks about each uncommitted file, and about each git-ignored file that no build, install or test made. Acceptance: given an uncommitted file in the worktree, when the close runs, then the worktree and the branch stay and the owner gets the file's name. (confirmed: skills/kiss-harness/references/close.md:55-67)
- **REQ-24** A push, a pull request, a tag and a release are each their own gate, also after "merge". Acceptance: given a merged run, when the remote is read, then no branch or tag is new without a yes. The one exception is the test branch of a CI proof. (confirmed: skills/kiss-harness/references/close.md:42-43, 82-84, skills/kiss-harness/SKILL.md:241-242, skills/kiss-harness/references/remote-proof.md:10-14)
- **REQ-25** The close asks once when the project names no docs gate, and once when it has an FSD to update. Acceptance: given a no to the docs run, when the next run closes, then it does not ask again, because the facts file says `none (owner declined)`. (confirmed: skills/kiss-harness/references/close.md:5-11)
- **REQ-26** The run ends with a look back: each mistake becomes a yes/no line at the merge gate. The next run asks each unanswered line first. Acceptance: given an unanswered line, when the next run starts, then that line is its first question. (confirmed: skills/kiss-harness/references/close.md:24-25, skills/kiss-harness/references/retro.md:20-25, skills/kiss-harness/SKILL.md:61-63)

### kiss-mini

- **REQ-27** `/kiss-mini <task>` starts a worker on a new branch `mini/<id>` in its own worktree. The base is `--base <branch>`, else the current branch. Acceptance: given a checkout on no branch and no `--base`, when the command runs, then no task starts and the reply says why. (confirmed: mods/kiss-mini/register.tsx:1107-1118, mods/kiss-mini/host.test.tsx:119, 171, 180)
- **REQ-28** `/kiss-mini ask <question>` gives an answer and changes no file and no git state. The mod denies the file tools and each git command that does not read. Any other shell command is held back only by the worker's rules. Acceptance: given a question task, when the worker calls Write or runs `git stash`, then the call is denied. (confirmed: mods/kiss-mini/register.tsx:189-191, 1170-1177, 1262-1266, skills/kiss-mini/references/handoff.md:103-105, mods/kiss-mini/tasks.test.tsx:757, mods/kiss-mini/reports.test.tsx:5)
- **REQ-29** `/kiss-mini watch` checks a pull request, a CI run or a test command with no model. The checks are 1 to 10 minutes apart, and the watch ends as expired after 24 hours. Acceptance: given a CI run that passes, when the next check runs, then the task is done with one toast. (confirmed: mods/kiss-mini/register.tsx:20-22, 496-513, 721-739, mods/kiss-mini/tasks.test.tsx:62, mods/kiss-mini/tasks.test.tsx:74, mods/kiss-mini/tasks.test.tsx:86)
- **REQ-30** On one device, one code task from the owner and three handed-off ones can work at the same time. The next one waits for a slot. Acceptance: given three handed-off code tasks that work, when a fourth starts, then it waits, and an owner's task still starts. (confirmed: mods/kiss-mini/register.tsx:2, 25-26, 786-790, mods/kiss-mini/tasks.test.tsx:158)
- **REQ-31** A code or bug task stops as failed after 90 minutes of work. The time it waits for a person does not count. Acceptance: given a stop by the limit, when the sender gets the message, then it names the last stage, the branch, the uncommitted files and the worktree. (confirmed: mods/kiss-mini/register.tsx:23, 536-544, 719, 1220-1222, mods/kiss-mini/tasks.test.tsx:354, 364, 639)
- **REQ-32** A code worker writes only in its worktree. It cannot push, merge or open a pull request. Acceptance: given a worker, when it runs `git push` or edits a file outside its worktree, then the call is denied with the reason. (confirmed: mods/kiss-mini/register.tsx:1253-1283, mods/kiss-mini/host.test.tsx:274, 300, 438)
- **REQ-33** A finished branch of the owner's own task is delivered by a press in the pane: Merge into the base, Push, Draft PR or Discard. Acceptance: given a ready task, when a message from another session or an agent asks for a push, then nothing changes. (confirmed: mods/kiss-mini/register.tsx:888-898, 1327-1333, mods/kiss-mini/host.test.tsx:119, 159)
- **REQ-34** "Merge into the base" merges locally and pushes nothing. It needs the base branch checked out and no other merge under way, and a conflict is undone. Acceptance: given a conflict, when the button is pressed, then the merge is aborted, a toast shows the words of git, and the task stays ready. (confirmed: mods/kiss-mini/register.tsx:966-977, mods/kiss-mini/host.test.tsx:147, 189, 203, mods/kiss-mini/discard.test.tsx:167)
- **REQ-35** A worker's question is answered in the pane, and the same worker goes on. A permission is answered only in the background host session. Acceptance: given a question, when the owner sends the answer, then that worker gets it and the task works again. (confirmed: mods/kiss-mini/register.tsx:578-597, 1219-1225, 1316-1324, mods/kiss-mini/tasks.test.tsx:180, 204)
- **REQ-36** A task that a session handed off with `return: true` sends its report to that session as one message, with a summary of at most 600 characters. Acceptance: given a hand-off that ends, when the sender reads its messages, then there is one report with a state, a summary, a branch, tests and the path of the full log. (confirmed: mods/kiss-mini/register.tsx:434-448, 650, mods/kiss-mini/tasks.test.tsx:37, 55)
- **REQ-37** A ready report with uncommitted files, or without a named acceptance check, goes back to the worker once. Acceptance: given a second report with uncommitted files, when it comes, then the task ends failed and the message names the files. (confirmed: mods/kiss-mini/register.tsx:624-645, mods/kiss-mini/reports.test.tsx:827, 848, 866)
- **REQ-38** The task list forgets an ended task after 7 days. A task that still holds a worktree or a branch stays until its Discard. Acceptance: given a task that ended 8 days ago with a worktree, when the clean-up runs, then its row stays. (confirmed: mods/kiss-mini/register.tsx:482-488, 890-891, mods/kiss-mini/discard.test.tsx:17, 44)
- **REQ-39** On an agent without the mod, the skill does the same flow by its own steps. A watch is then checked only when the owner asks for `status`. Acceptance: given Codex and a watch, when nobody asks for the status, then no check runs. (confirmed: skills/kiss-mini/SKILL.md:14-18, 46-71)

### kiss-doctor

- **REQ-40** The checks print one line per item with OK, INFO, WARN or FAIL, and a count line at the end. A FAIL line names the README section with its fix. The skill calls an agent ready for a run only when that agent has no FAIL line. Acceptance: given a device with no CodeGraph, when the checks run, then a FAIL line names it and the exit code is 1. (confirmed: skills/kiss-doctor/scripts/doctor.py:371-388, 1854-1875, skills/kiss-doctor/SKILL.md:44-47)
- **REQ-41** `setup` shows a numbered plan and waits. Each item has its command, its source and what it changes. The owner answers all, none or the numbers. Acceptance: given a plan of 3 items and the answer `1,3`, when it is applied, then item 2 does not run. (confirmed: skills/kiss-doctor/SKILL.md:19-29, skills/kiss-doctor/scripts/doctor.py:695-710, 772-782)
- **REQ-42** The apply step refuses a plan that changed since the owner saw it, and an answer that is not in the plan. Acceptance: given another plan id, when `--apply` runs, then it prints `refused` and nothing runs. (confirmed: skills/kiss-doctor/scripts/doctor.py:689-692, 781-783, 809-810)
- **REQ-43** Setup runs one item at a time and stops at the first failure. Then it runs the checks again. Acceptance: given item 1 that fails, when the output is read, then it names item 1 as FAIL and lists the items that did not run. (confirmed: skills/kiss-doctor/scripts/doctor.py:787-800, 813-819)
- **REQ-44** Setup never runs `sudo` and never edits a shell profile. It prints those steps for the owner. Acceptance: given a Linux device with `apt`, when git is missing, then the plan shows the `sudo` command under "For you to do", with no number. (confirmed: skills/kiss-doctor/scripts/doctor.py:670-682, 713-725, 784-786)
- **REQ-45** Before setup or the feedback switch changes a settings file or an old rule in an instructions file, it writes a backup beside it. Your lines outside the replaced section stay. Acceptance: given an edited rule section, when its item runs, then a file with `.kiss-backup-` in its name is there. (confirmed: skills/kiss-doctor/scripts/doctor.py:267-286, 302-323, 520-548)

### kiss-docs

- **REQ-46** With no word, the skill picks the document from the request. With no document in the request, it does the brief, the FSD and the design, and the owner approves each before the next. Acceptance: given `all`, when the owner has not approved the brief, then no FSD is there. (confirmed: skills/kiss-docs/SKILL.md:17-27, 111-114)
- **REQ-47** The skill never overwrites a page that exists without a question. Acceptance: given a page at the target path, when the job runs, then the page is the same until the owner says yes. (confirmed: skills/kiss-docs/SKILL.md:52)
- **REQ-48** In an FSD, each rule is a `REQ-n` line with an acceptance check, and each thing that must stay is a `KEEP-n` line. Acceptance: given a new FSD, when each `REQ` line is read, then it holds the word "Acceptance". (confirmed: skills/kiss-docs/SKILL.md:42-43, 92, skills/kiss-docs/templates/fsd.md:40, 51)
- **REQ-49** A product has one living FSD. A change gets a dated record, and the fold puts it into the living FSD after the merge. The REQ and KEEP numbers of a change, also in its brief, continue after the highest in the living FSD. Acceptance: given a built record, when the fold ends, then the record's status is built and the living FSD has its rules. (confirmed: skills/kiss-docs/SKILL.md:36-37, 70-85, 94-99, skills/kiss-housekeeping/standard.md:144-145)
- **REQ-50** `back-fill` marks each claim as confirmed, inferred or not confirmed, at one fixed commit. A script checks that each cited line is there. Acceptance: given a cited line past the end of its file, when `cite.py` runs, then it exits 1 and names the citation. (confirmed: skills/kiss-docs/references/back-fill.md:24-35, 41-43, skills/kiss-docs/scripts/cite.py:141-163)
- **REQ-51** In `back-fill`, the pages for decisions, rules that must hold and owners are proposals with the status draft, until the owner confirms them. Acceptance: given a new decision log from `back-fill`, when its status line is read, then it says `draft`. (confirmed: skills/kiss-docs/references/back-fill.md:20-22, 36-37)
- **REQ-52** A PDF is made only for the word `pdf`. When a plugin it needs is missing, the job names it and changes no file. Acceptance: given no kami, when `pdf <name>` runs, then `docs/pdf/` is as it was. (confirmed: skills/kiss-docs/SKILL.md:11, 24, 58-59, skills/kiss-docs/references/pdf.md:10-15, 39-43)

### kiss-housekeeping

- **REQ-53** The clean-up starts only on the owner's ask. It shows a plan with one question for each missing or old document before it moves a page. It makes no empty page: a page the owner does not want now is named on the docs map as "not written yet". Acceptance: given a plan with an open question, when `git log` is read, then no page has moved. (confirmed: skills/kiss-housekeeping/SKILL.md:12, 46-55, 57-61, skills/kiss-housekeeping/standard.md:118)
- **REQ-54** A docs gate goes into the project as its own copy. It fails on a broken link or anchor, a missing status line, an unlinked page, an old name or a copied page. Acceptance: given a planted broken link, when `tools/check_docs.py` runs, then it exits 1 and names the page and the line. (confirmed: skills/kiss-housekeeping/SKILL.md:69-75, skills/kiss-housekeeping/scripts/check_docs.py:168-231, 245-254)
- **REQ-55** A page move updates the links to the page and the full paths in the repo's text files. It lists each bare file name for a fix by hand. Acceptance: given a move with no `--apply`, when it runs, then no file changes. (confirmed: skills/kiss-housekeeping/SKILL.md:61, skills/kiss-housekeeping/scripts/move_docs.py:1-17)
- **REQ-56** The clean-up ends with a test: fresh readers answer at least 20 questions from the docs alone. The run is done only when links route each one and no answer is wrong. Acceptance: given one wrong answer, when the page is fixed, then fresh readers get that question again. (confirmed: skills/kiss-housekeeping/routing.md:9-13, 24-27, 39-42, skills/kiss-housekeeping/SKILL.md:82-83)

### kiss-dream

- **REQ-57** "Tidy up memory", or the skill's own command, starts the whole flow. After other words, the skill shows the plan and waits for a yes. Acceptance: given "clean my notes", when no yes came, then no note has changed. (confirmed: skills/kiss-dream/SKILL.md:12-13)
- **REQ-58** When another program holds the memory folder's lock, or changed a note, the write is refused. Acceptance: given a live lock under one hour old, when a write runs, then it exits 3, prints the report table and changes no note. (confirmed: skills/kiss-dream/scripts/guard.py:60-107, skills/kiss-dream/SKILL.md:35-43)
- **REQ-59** Before an old note goes, a second agent checks each fact that the new notes lack. After it, fresh readers answer 10 to 20 questions from the new notes. Acceptance: given a lost fact that is still true, when the check ends, then the fact is in a new note. (confirmed: skills/kiss-dream/SKILL.md:55-58, 70-82)
- **REQ-60** Old notes and transcripts go to the Trash, never to `rm -rf`. A session used in the last 24 hours stays, and a run with no recorded metrics is asked about first. Acceptance: given a session used one hour ago, when the disk step ends, then its files are in place and the report names it. (confirmed: skills/kiss-dream/SKILL.md:14-15, 92-100, skills/kiss-dream/scripts/guard.py:121-132, 137-164)
- **REQ-61** The memory check fails on a password, key or token, on a note that is not in the index, and on an index of 200 lines or more. Acceptance: given a note with an API key, when `check_memory.py` runs, then it exits 1 and names the note and the line. (confirmed: skills/kiss-dream/scripts/check_memory.py:20-22, 60-62, 70-71, 82-86, 90-97)

### kiss-system-design

- **REQ-62** An idea that fits one run goes to kiss-harness, and the skill writes no design file. Acceptance: given a request for one feature, when the size check ends, then `.kiss/design/` has no new folder. (confirmed: skills/kiss-system-design/SKILL.md:21-24)
- **REQ-63** The skill settles one decision at a time, and only the owner answers. Each decision keeps its rejected options with their reasons. Acceptance: given a settled decision, when its file is read, then it has an answer and the rejected options. (confirmed: skills/kiss-system-design/SKILL.md:36-55, skills/kiss-system-design/references/map.md:44-59)
- **REQ-64** The result is a design page and an ordered plan of runs in the project's docs. The working files stay out of git. Acceptance: given a finished design, when the plan is read, then each goal of the design is in one run brief and no link goes into `.kiss/design/`. (confirmed: skills/kiss-system-design/SKILL.md:14-19, 56-73)

### kiss-code-clean

- **REQ-65** The skill never runs the repo's code and changes no tracked file. Its one result is a ranked list in `.kiss/clean/`, and it starts a pick only on the owner's word. Acceptance: given a run, when `git status` is compared before and after, then it is the same. (confirmed: skills/kiss-code-clean/SKILL.md:14-17, 66-73)
- **REQ-66** A script ranks the list: bugs and security first, then risky code with no test, then slow code, then code to delete, merge or split, then debt. It never overwrites a list. Acceptance: given an output file that exists, when `rank.py` runs, then it exits 2 and the file stays. (confirmed: skills/kiss-code-clean/SKILL.md:56-59, 69-70, skills/kiss-code-clean/scripts/rank.py:14-24, 71-73)
- **REQ-67** A delete candidate shows that nothing uses it. Without CodeGraph, the list has no delete candidate and says so. Acceptance: given a function that is called by its name in a string, when the list is read, then it is not a delete candidate. (confirmed: skills/kiss-code-clean/SKILL.md:41-55)

### Feedback mode

- **REQ-68** The mode is off by default, and only the value `1` of `KISS_FEEDBACK` turns it on. When it is off, a skill run has no feedback step. Acceptance: given `KISS_FEEDBACK=true`, when `feedback.py` runs, then it prints nothing. (confirmed: rules/feedback.py:20-29, 42-43, rules/feedback.md:7-8)
- **REQ-69** When it is on, each run ends with one block, also a run that stops early. The block names no project, path, code, data or secret. Acceptance: given a run of one skill inside another, when the last message is read, then it has one block that names both skills. (confirmed: rules/feedback.md:10-33, rules/feedback.py:28-29)
- **REQ-70** `kiss-doctor feedback on` writes a file only for Claude Code. For the other agents it prints the line to add. Acceptance: given `feedback on codex`, when it ends, then no file has changed. (confirmed: skills/kiss-doctor/SKILL.md:13-17, skills/kiss-doctor/scripts/doctor.py:499-517, 1856-1865)

## Error and edge cases

| Case | What the user sees | Rule | Evidence |
|---|---|---|---|
| A skill that KISS calls is not installed | the step uses KISS's own copy of the rule; the run's record says which skills it used | KEEP-3 | (confirmed: skills/kiss-harness/SKILL.md:20-35, 101-102) |
| A newer KISS is installed than the one that runs | `KISS <new> is installed`, with the advice to start the run in a new session | none | (confirmed: skills/kiss-harness/scripts/prompt.py:193-202, skills/kiss-harness/SKILL.md:58-60) |
| The facts file lacks a line the run reads | one WARN per line at the tickets gate, with what no line means; the run goes on | REQ-2 | (confirmed: skills/kiss-harness/scripts/prompt.py:48-51, 238-246, skills/kiss-harness/scripts/tickets.py:920, skills/kiss-harness/SKILL.md:92-94) |
| The test queue's folder cannot be written, or the computer has no file lock | one line that says so; the test starts at once, with no queue | REQ-78 | (confirmed: skills/kiss-harness/scripts/heavy.py:161-198) |
| A CI proof could not run | one line with the reason; the next proof still runs. After two in a row, or when it is not known what the proof pushed, no more proofs run and the close uses the local full check | REQ-18 | (confirmed: skills/kiss-harness/references/remote-proof.md:57-61, skills/kiss-harness/scripts/proof.py:294-312) |
| A CI proof pushed to a branch it may not use | at once, the name of the branch or tag; you decide how to undo it | REQ-71 | (confirmed: skills/kiss-harness/references/remote-proof.md:50-56) |
| The main branch moved during the run | the build step and the checks of the files both sides changed run on the merge result; a failure is a gate | REQ-22 | (confirmed: skills/kiss-harness/references/close.md:47-51) |
| An agent's context is nearly full | a new agent takes over from the run's record; the owner has nothing to do | REQ-13 | (confirmed: skills/kiss-harness/SKILL.md:125-127, skills/kiss-harness/references/agents.md:14-24, skills/kiss-harness/scripts/metrics.py:635-652) |
| `/kiss-mini` with no words after `ask` or `watch` | one line that says what to type; no task starts | REQ-28, REQ-29 | (confirmed: mods/kiss-mini/register.tsx:1104-1106, 1115) |
| The background session of kiss-mini cannot start | "failed: could not start a host" with the reason; the task is failed | REQ-27 | (confirmed: mods/kiss-mini/register.tsx:872-886, mods/kiss-mini/tasks.test.tsx:676) |
| That session ends while a worker works | the task fails with "its host session ended"; the worktree and the branch stay for Discard | REQ-38 | (confirmed: mods/kiss-mini/register.tsx:747-767, mods/kiss-mini/tasks.test.tsx:595, mods/kiss-mini/reports.test.tsx:582) |
| A second press while a delivery runs | nothing: the first press has the task | REQ-33 | (confirmed: mods/kiss-mini/register.tsx:899-910, 930-931, mods/kiss-mini/host.test.tsx:252) |
| A branch was merged by hand or by a run | the task goes to done and its worktree goes, but a worktree with uncommitted changes, or that git cannot read, stays; a toast and a message to the sender say where | REQ-38 | (confirmed: mods/kiss-mini/register.tsx:690-717, mods/kiss-mini/tasks.test.tsx:714, mods/kiss-mini/reports.test.tsx:75, 92) |
| A report comes after the task was stopped | it is sent once, marked "late report, after its stop"; the task stays failed | REQ-31 | (confirmed: mods/kiss-mini/register.tsx:563-572, mods/kiss-mini/tasks.test.tsx:406) |
| A hand-off brief is over 1,500 characters | refused with the count; the owner's own long text is cut in the brief and saved whole beside it | REQ-36 | (confirmed: mods/kiss-mini/register.tsx:88, 376-390, 826, 1138, mods/kiss-mini/host.test.tsx:262) |
| An older or edited copy of the CodeGraph rule | a WARN; setup offers to replace that section after a backup | REQ-45 | (confirmed: skills/kiss-doctor/scripts/doctor.py:176-205, 608-617) |
| A settings file that is not valid JSON | "cannot read it as a JSON object"; the file is untouched | REQ-45 | (confirmed: skills/kiss-doctor/scripts/doctor.py:533-548) |
| kiss-doctor on Antigravity | reads `~/.gemini/config/plugins/` and `~/.gemini/config/mcp_config.json`; when `mcp_config.json` cannot be read, MCP setup is by hand | REQ-40 | (confirmed: skills/kiss-doctor/scripts/doctor.py:126-138, 413-427, 899-901) |
| agentmemory is not there or fails | that step is skipped and its report row says why | none | (confirmed: skills/kiss-dream/SKILL.md:46-50) |
| A PDF build that fails | the job stops, and the last PDF stays as it was | REQ-52 | (confirmed: skills/kiss-docs/references/pdf.md:39-43) |

## Keep list

- **KEEP-1** WHEN a run or a side task ends THE SYSTEM SHALL CONTINUE TO push nothing without the owner's yes, a standing yes for a CI proof's test branch, or the owner's press. (confirmed: skills/kiss-harness/SKILL.md:241-242, skills/kiss-harness/references/close.md:42-43, skills/kiss-harness/references/remote-proof.md:10-14, skills/kiss-harness/templates/implementer.md:5, mods/kiss-mini/register.tsx:1276-1283)
- **KEEP-2** WHEN a step can lose data or record a false result THE SYSTEM SHALL CONTINUE TO check it in a script, not only in the skill's text. (confirmed: skills/kiss-dream/scripts/guard.py:98-107, skills/kiss-harness/scripts/metrics.py:655-691, 747-749, skills/kiss-harness/scripts/proof.py:194-218, skills/kiss-doctor/scripts/doctor.py:781-786, skills/kiss-harness/scripts/tickets.py:96-104)
- **KEEP-3** WHEN a skill from another plugin is missing THE SYSTEM SHALL CONTINUE TO do the run by its own copy of the rule. (confirmed: skills/kiss-harness/SKILL.md:18-35, skills/kiss-code-clean/SKILL.md:19-25, skills/kiss-mini/SKILL.md:20-31)
- **KEEP-4** WHEN an agent sends a message THE SYSTEM SHALL CONTINUE TO refuse it as the owner's yes. (confirmed: skills/kiss-harness/references/side-tasks.md:24-25, skills/kiss-mini/SKILL.md:83-84, mods/kiss-mini/register.tsx:1212-1219, mods/kiss-mini/host.test.tsx:159, mods/kiss-mini/tasks.test.tsx:652)
- **KEEP-5** WHEN a run merges THE SYSTEM SHALL CONTINUE TO move the main branch only by a fast-forward to a tested commit, and never by force. (confirmed: skills/kiss-harness/references/close.md:44-54, 71-73)
- **KEEP-6** WHEN a run's worktree has uncommitted work THE SYSTEM SHALL CONTINUE TO leave it in place and ask. (confirmed: skills/kiss-harness/references/close.md:55-59)
- **KEEP-7** WHEN something is missing on a device THE SYSTEM SHALL CONTINUE TO install it only on the owner's request, after the owner sees the command. (confirmed: skills/kiss-doctor/SKILL.md:10-11, 24-29)
- **KEEP-8** WHEN the feedback mode is off THE SYSTEM SHALL CONTINUE TO print nothing about it in a skill's run, except in kiss-doctor's report. (confirmed: rules/feedback.py:20-22, skills/kiss-doctor/scripts/doctor.py:493-496)
- **KEEP-9** WHEN KISS runs on Claude Code, Codex, Gemini CLI or Antigravity THE SYSTEM SHALL CONTINUE TO give the same flow, with each agent's own way to start a subagent. (confirmed: skills/kiss-harness/references/agents.md:3-12, skills/kiss-mini/SKILL.md:63-64, skills/kiss-doctor/scripts/doctor.py:27)
- **KEEP-10** WHEN a memory note is replaced or removed THE SYSTEM SHALL CONTINUE TO keep the old one until it is in the Trash. (confirmed: skills/kiss-dream/SKILL.md:14-15, 68-76, 105-108, skills/kiss-dream/scripts/guard.py:121-132, 179-183)
- **KEEP-11** WHEN a kiss-mini worker waits for the owner THE SYSTEM SHALL CONTINUE TO keep its worktree and its branch until the answer or a Discard. (confirmed: skills/kiss-mini/SKILL.md:67-69, skills/kiss-mini/references/handoff.md:74-76, mods/kiss-mini/reports.test.tsx:552)
- **KEEP-12** WHEN kiss-code-clean looks for work THE SYSTEM SHALL CONTINUE TO change no tracked file. (confirmed: skills/kiss-code-clean/SKILL.md:14-17, 70-71)
- **KEEP-13** WHEN the owner starts a KISS skill that is for rare use THE SYSTEM SHALL CONTINUE TO let only the owner start it. (confirmed: skills/kiss-doctor/SKILL.md:4, skills/kiss-docs/SKILL.md:4, skills/kiss-system-design/SKILL.md:4, skills/kiss-code-clean/SKILL.md:4)

## Open questions

- On Gemini CLI, how to continue a subagent is "not documented", so each fix round starts a new agent. Has a whole run been tried on Gemini CLI or Antigravity?, owner: Rex57. (confirmed: skills/kiss-harness/references/agents.md:7-15)
