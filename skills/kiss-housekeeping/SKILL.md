---
name: kiss-housekeeping
description: Docs housekeeping of a repo - one home per fact, page kinds, the map, stale pages, names, safe moves, pages true to the code, and a docs gate in its tests. Use for a docs clean-up or reorganisation ("clean up the docs", "housekeeping", "docs gate"), for one page or the agent file ("make our CLAUDE.md better"), and for the docs Upkeep at a harness close.
allowed-tools: Bash(python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" *)
---

# Housekeeping

The end state: each fact has one **home**. Each page is a **living page** (kept true), a **log** (append-only), a **record** (dated, kept as written) or **history** (in `archive/`). One **map** routes every reader. A **gate** in the test suite keeps it that way. The standard behind these words is in [standard.md](standard.md): read it before step 2. It also says what to do when the standard and the repo disagree.

The skill keeps each page true to the code three ways: step 3 checks each claim of "current" against the code, U2 reads each page a change touched against the code before it gets a new `Reviewed` date, and the routing test scores each answer against the code.

Pick the run:
- **First run**: the owner asks for a clean-up. A repo with no gate gets one only on that ask. Do steps 1 to 8.
- **Upkeep**: the gate exists, and a phase or a harness run closes, or a page is added. Do steps U1 to U3.
- **One page**: the owner asks to write or restructure one page (the agent file, a long living page), or to make the agent file better, also in a repo with no gate. Do steps 2 to 5 and 7 for that page and the pages its facts move to; step 7's routing test asks only about the moved facts, as U4 runs it. In a repo with no gate, skip step 5 item 11 (the gate), and in step 7 run the gate as a report and read only its lines for the pages the run touched (their `size`, link, anchor and name lines).

## Skills it uses when they are installed

| Skill | From | Used in | Without it |
|---|---|---|---|
| `writing-for-agents` | Matt Pocock's skills | step 5, the agent file: called before its write | the rules of [standard.md](standard.md), "The agent file" |

Claude Code and Codex name it `mattpocock-skills:writing-for-agents`.

`HK` is this skill's folder (the folder of this file). The scripts are in `$HK/scripts/`. Each one prints its own usage and has a `--selftest`. They use the standard library only, and each one is read-only or a dry run unless you pass `--apply`. Run them as `python3 -I "$HK/scripts/<name>.py"`: each adds its own folder to its import path, so they find each other there.

Every commit of a run: stage each file by explicit path, never `git add -A` or a folder, and read `git diff --cached --stat` before the commit.

## First run

### 1. Ground
1. Make a branch by the repo's delivery rules, from a clean tree.
2. List the open branches that change docs (`git log main..<branch> -- '*.md'`). A move under an open branch turns into a conflict later. Settle each with the owner: merge one whose content the owner approved into your branch (never into main), or leave its pages alone.
3. Run the suite once. The repo's own rules (lint, layering, "every selftest is collected") bind the gate's copy too (step 6).

Done when the branch exists, the suite is green, and no open branch changes a page you will move.

### 2. Inventory
Run `python3 -I "$HK/scripts/inventory.py" <repo> > inventory.json`, and `python3 -I "$HK/scripts/check_docs.py" <repo>` for the baseline: the gate is read-only, so run it as a report from here on, and install it in the suite only in step 6. Each tracked `.md` file gets a row (its JSON keys in brackets): path [path], kind [kind], lines [lines], last change [date], title [title], inbound links [inbound], broken links [broken], old names [old], copies [copy_of], and path users [used_by]. `used_by` lists the code, tests, tools and config that name the file's path; these are its **path users**.
Done when the row count equals `git ls-files '*.md' | wc -l`. Print both numbers.

### 3. Classify
Read the opening and the outline of every file. Read the whole file where its action depends on it. Give each row one action (KEEP, UPDATE, MOVE, MERGE, SPLIT, ARCHIVE, DELETE, NEW), a target path, and a reason that names its evidence. Then build the **topic table**: each topic that more than one file holds, the files that hold it, and its one home.

Evidence, strongest first:
1. The code or the running service.
2. The page's own banner ("snapshot", "superseded").
3. Its links and path users.

A date alone proves nothing: an old page can be true, and a page edited yesterday can be stale. Check a claim of "current" against the code, never against another document. The rules for the hard cases (a contract the code now holds, a dated block inside a living page, a file that code cites by name) are in [standard.md](standard.md), "Classifying".
The agent file (`CLAUDE.md`, `AGENTS.md`) gets a row like any page: each fact it holds that has another home is MOVE, and what it must hold stays ([standard.md](standard.md), "The agent file").
Then list the **missing and old documents**: each knowledge page of the layout that the repo lacks (`ARCHITECTURE.md`, an interface spec, a data reference, a settings reference, a page on how to run the tests, `docs/decisions.md`, `SPEC.md`, `OWNERS.md`), a missing FSD, each change FSD (`docs/design/*-fsd.md`) whose status is not built, and a living FSD the gate marks old (its stale warning). A missing `ROADMAP.md`, `CHANGELOG.md`, runbook or tutorial only gets a named home on the map.
Done when every row has an action, every topic in the table has exactly one home, and each missing or old document is listed.

### 4. Owner review
Publish the plan for the owner, with the topic table (topic, files, home). With more than 40 rows, use a page with a filter table and the counts per action. Name the decisions that belong to the owner: a change to the agent's own instructions, a page that people use being retired, a split of a contract that tests read. Give your recommendation for each one. Show the agent file's new outline, and each rule it drops or moves, with its new home.
Ask one numbered question per document of step 3's missing and old documents, never one question for several. A missing page or FSD: "<page>: fill it in now, or name its home on the map ('not written yet')?" A change FSD not marked built: "<page>: is it built? (yes: put it into the living FSD)". An old living FSD: "<page>: check it again by back-fill?" No answer makes an empty file. A request that already asks for every missing page is the yes for each of them: of those, ask only about what changes how people work (the gate, the agent file).
Done when the owner has answered each decision.

### 5. Execute
Make one commit per step, in this order. The early steps make the later moves smaller.
1. Delete exact copies and stubs.
2. Retire superseded pages to `archive/`, and write `archive/README.md`.
3. Records: give each a date-first name, put it beside the living page it feeds, and list it in that page's index.
4. Move the pages that keep their content to their new homes.
5. Splits and merges: write each new home from its sources, then cut each source down to a link.
6. Names: write the glossary first, then fix the living pages.
7. Status lines on every living page and log.
8. The map.
9. The agent file. Call the Skill tool with `mattpocock-skills:writing-for-agents` before the write, also when the file looks good. Write or rewrite it by [standard.md](standard.md), "The agent file" (a repo with none gets `AGENTS.md` and a one-line `CLAUDE.md`, where that section says). Write each fact you cut into its home first, then cut the agent file's copy to one line and a link: a run stopped between the two leaves the fact in two places, never in none.
10. Fill-in (First run, for each document the owner said to fill in or fold): follow kiss-docs's steps from the plugin folder, after the moves have put the existing facts in their homes. Missing pages, a missing FSD and an old FSD: `$HK/../kiss-docs/references/back-fill.md`. A built change FSD: the fold in `$HK/../kiss-docs/SKILL.md` (its fsd job); the owner's step-4 "built" is the fold's "merged" answer, so the fold asks no second question, and its other rules hold (the Summary cap, the planned marks, the commit line and `Reviewed:`). Then link each new page from the map, and replace its "not written yet" line. The owner types no command.
11. The gate (step 6).

Every move goes through `python3 -I "$HK/scripts/move_docs.py"`. It runs `git mv`, rewrites the links, and replaces the old paths. Fix each path user it reports **in the same commit**, then run the tests those path users belong to, and every test that scans docs: a split can take away the one example a scan counts on. [moves.md](moves.md) lists the path users that a script cannot see.

Commit each step before you start the next one. Two steps' edits in one file cannot be split into two commits afterwards without an interactive tool.

Before you write a fact into its home (also for U1's agent file), search that page for the fact's subject and its decision number, not only its exact words: the page can hold the fact in other words, and a second copy makes two homes.

Before a split, copy the whole page to `archive/<date>-before-split/`, so nothing is lost. Then write each new home short, from the page, and link the copy once.
Done when every commit leaves the suite green, with the denominator printed.

### 6. Gate
Copy `$HK/scripts/check_docs.py` into the repo as `tools/check_docs.py`: the project owns its copy, never a path into this skill (that path changes with each version). Fill in its `CONFIG` (when the product itself is Markdown, such as skills or prompts, add its folders to `agent_files` as patterns (`skills/*`; a plain folder name matches nothing there): links and names are checked, and no status line is asked), and add it to the suite: a test that runs `python3 -I tools/check_docs.py <repo>` and expects exit 0, plus one that runs its `--selftest`. Run it. Then plant each fault once: a broken link, a broken anchor (`page.md#gone`), an orphan, an old name (with no glossary yet, plant a temporary `docs/reference/glossary.md` with one old name, and remove both after), a missing status line. Revert each plant. When the repo has a facts file (`.kiss/project.md`), write the gate's command on its `Docs gate:` line.
Done when the gate passes on the repo and goes **red** on each plant.

### 7. Verify once
Run the full suite and the gate on the exact commit you merge or tag, after the branch switch: a working tree can keep an empty folder that git no longer has, and a check can pass on it. Check everything that serves or packs docs: served pages, release packs, generated sites. Report before and after, each with its denominator: files per kind, broken links, old names in living pages, orphans.

Run each setup, build, test and lint command the agent file names, as written, in a clean clone of the merged commit: each must exit as the file says. A command that changes a system outside the clone (a deploy, a migration, a push), or starts, stops or rebuilds a local service that other work shares (a container, a database), is checked by reading only.

Then run the routing test, before and after ([routing.md](routing.md)). The steps above fix the structure and the names; they do not make a page true, and a page that moved keeps every stale line it had. Write each question so the code holds its answer. Fix each wrong answer the test finds in this run, and list each partial one as upkeep. After the fixes, start fresh readers again on each question that was not routed or was wrong: only a measured result counts. When you cannot start fresh readers, say that the routing test did not run: the run is then not done. Report the number of topics with more than one home: it must be 0.
Done when the gate is green on the merged commit (a One page run in a repo with no gate: the report has no `size`, link, anchor or name line for a page the run touched), each command of the agent file ran as written, every routing question is routed by links with no wrong answer in the last measured run, each question's truth names a file and line in the code and was written to its scratch file before the readers ran, and no topic has more than one home.

### 8. Fold back
Write down what the run taught, where it belongs:
- A lesson about the project (a trap, a path user, a convention) goes into the project's facts file (`.kiss/project.md`), or the repo's agent instructions file when it has none.
- A lesson about this skill (a step, rule or script that was wrong, missing or useless) goes to the KISS owner as file, line and new text (in the feedback block when the feedback mode is on).

Done when each lesson of the run is in one of the two.

### The report
Start the First run's report with one line per step (1 to 8): its Done line, and met or not met, with the reason when not met. The green results (the gate, the suite, the routing totals) come after that table. When another KISS skill ran in the same request, its table follows under its own heading.

!`python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" 9 kiss-housekeeping`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS plugin folder>/rules/feedback.py 9 kiss-housekeeping` and follow what it prints.)

## Upkeep

- **U1.** Copy the whole `$HK/scripts/check_docs.py` over the project's `tools/check_docs.py` every time, whatever the difference, then put the project's `CONFIG` assignment back (the last one; Python's `ast` gives its lines). Apart from `CONFIG`, the copy must equal the master: end the copy with `diff "$HK/scripts/check_docs.py" tools/check_docs.py`, and only the `CONFIG` lines may differ. Run the gate. Fix each failure at its home. When the project's gate is not `tools/check_docs.py` (for example a committed copy of the skill), compare it with the master and report the difference; replace it only on the owner's word. Fix each `size` warning: move the agent file's longest part to its docs home, and leave one line and a link.
- **U2.** Read each living page that the phase touched against what changed, and the agent file when the change touched a command, rule or trap it states. Make it true, and set its `Reviewed` date to today, even when no line changed: each page read in full against the change earns it. A living page with only some lines read against the change keeps its old Reviewed date; say so in the report. A page too long to read in one pass (a contract, a guide): split it by section across parallel reviewers, at most 8 at once. First list the exact strings the tests read from the page (search the tests for the page's file name; an `index("...")` on its text is a pointer like a path), and give that list to every reviewer and to the editor. Each reviewer checks every claim in its section against the code and returns a JSON list of `{"page", "old", "new", "reason", "evidence"}`: the exact old text, its replacement, why, and the file and line that show it. One editor then checks each finding against the code and applies them all in one scripted pass, where each edit must match exactly once. A names pass is not a review: only a review earns today's `Reviewed` date. In a harness run the date is set at the close, and a date an implementer set is no review: that page gets the full read. A page that already carries today's `Reviewed` date from a review and changed again since that review gets a read of the new change against the code, not a second full read.
- **U3.** Put each new page where [standard.md](standard.md) "Where a new page goes" says. Add each new record to its index.
- **U4.** When the map changes, or an outside document (a spec, an audit, a stakeholder's questions) arrives to be checked against the system, run the routing test ([routing.md](routing.md)) on the tree as it is. Fix each wrong answer at its home.
!`python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" U5 kiss-housekeeping`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS plugin folder>/rules/feedback.py U5 kiss-housekeeping` and follow what it prints.)
