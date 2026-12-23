---
name: kiss-housekeeping
description: Docs housekeeping of a repo - one home per fact, page kinds, the map, stale pages, names, safe moves, pages true to the code, and a docs gate in its tests. Use for a docs clean-up or reorganisation ("clean up the docs", "housekeeping", "docs gate"), for one page or the agent file ("make our CLAUDE.md better"), and for the docs Upkeep at a harness close.
allowed-tools: Bash(python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" *)
---

# Housekeeping

The end state: each fact has one **home**. Each page is a **living page** (kept true), a **log** (append-only), a **record** (dated, kept as written) or **history** (in `archive/`). One **map** routes every reader. A **gate** in the test suite keeps it that way. [standard.md](standard.md) defines these words. Read it whole before a First run or a One page run; Upkeep needs only the parts its steps name.

Pick the run:
- **First run**: the owner asks for a clean-up. A repo with no gate gets one only on that ask. Do steps 1 to 8.
- **Upkeep**: the gate exists, and a phase or a harness run closes, or a page is added. Do steps U1 to U3, and U4 when its condition holds.
- **One page**: the owner asks to write or restructure one page (the agent file, a long living page), or to make the agent file better, also in a repo with no gate. Do steps 2 to 5 and 7 for that page and the pages its facts move to; the routing test asks only about the moved facts. In a repo with no gate, install none: run the gate as a report, and read only its lines for the pages the run touched.

## Skills it uses when they are installed

| Skill | From | Used in | Without it |
|---|---|---|---|
| `writing-for-agents` | Matt Pocock's skills | step 5, the agent file: called before its write | the rules of [standard.md](standard.md), "The agent file" |

Claude Code and Codex name it `mattpocock-skills:writing-for-agents`.

`HK` is this skill's folder (the folder of this file). Run its scripts as `python3 -I "$HK/scripts/<name>.py"`; `--help` prints the usage. They use the standard library only, and each one is read-only or a dry run unless you pass `--apply`.

In every commit of a run, stage each file by explicit path, never `git add -A` or a folder: that takes other people's work too. Read `git diff --cached --stat` before the commit: `git mv` stages its renames at once, so a commit for another item takes them too. To commit one file while moves are staged, use `git commit -- <path>`.

## First run

### 1. Ground
Work on a branch made by the repo's delivery rules, from a clean tree. List the open branches that change docs (`git log main..<branch> -- '*.md'`): a move under an open branch turns into a conflict later. Settle each with the owner: merge one whose content the owner approved into your branch (never into main), or leave its pages alone.
Done when the branch exists, the suite is green, and no open branch changes a page you will move.

### 2. Inventory
Run `python3 -I "$HK/scripts/inventory.py" <repo> > inventory.json`, and `python3 -I "$HK/scripts/check_docs.py" <repo>` for the baseline: the gate is read-only, so run it as a report from here on, and install it in the suite only in step 6. Each tracked `.md` file gets a row (its JSON keys in brackets): path [path], kind [kind], lines [lines], last change [date], title [title], inbound links [inbound], broken links [broken], old names [old], copies [copy_of], and path users [used_by]. `used_by` lists the code, tests, tools and config that name the file's path; these are its **path users**.
Done when both ran: their counts are the "before" of the report.

### 3. Classify
Give each row one action (KEEP, UPDATE, MOVE, MERGE, SPLIT, ARCHIVE, DELETE, NEW), a target path, and a reason that names its evidence. Then build the **topic table**: each topic that more than one file holds, the files that hold it, and its one home.

Evidence, strongest first: the code or the running service; the page's own banner ("snapshot", "superseded"); its links and path users. A date alone proves nothing. Check a claim of "current" against the code, never against another document. [standard.md](standard.md) has the hard cases in "Classifying", and in "The agent file" what `CLAUDE.md` or `AGENTS.md` must hold: each other fact in it is MOVE.

In a First run, also list the **missing and old documents**: each knowledge page of the layout that the repo lacks (`ARCHITECTURE.md`, an interface spec, a data reference, a settings reference, a page on how to run the tests, `docs/decisions.md`, `SPEC.md`, `OWNERS.md`), a missing FSD, each change FSD (`docs/design/*-fsd.md`) whose status is not built, and a living FSD the gate marks old (its stale warning). A missing `ROADMAP.md`, `CHANGELOG.md`, runbook or tutorial only gets a named home on the map.
Done when every row has an action, every topic in the table has exactly one home, and each missing or old document is listed.

### 4. Owner review
Publish the plan for the owner, with the topic table (topic, files, home); give a long plan a filter. Name the decisions that belong to the owner, each with your recommendation: a change to the agent's own instructions, a page that people use being retired, a split of a contract that tests read. Show the agent file's new outline, and each rule it drops or moves, with its new home.

Ask one numbered question per missing or old document, never one question for several:
- A missing page or FSD: "<page>: fill it in now, or name its home on the map ('not written yet')?"
- A change FSD not marked built: "<page>: is it built? (yes: put it into the living FSD)"
- An old living FSD: "<page>: check it again by back-fill?"

No answer makes an empty file. A request that already asks for every missing page is the yes for each of them: of those, ask only about what changes how people work (the gate, the agent file).
Done when the owner has answered each decision. Step 5 starts only then.

### 5. Execute
Make one commit per kind of change, in this order: exact copies and stubs deleted, superseded pages to `archive/` (with its `README.md`), records, moves, splits and merges, names, status lines, the map, the agent file, the fill-in, the gate (step 6). The early ones make the later moves smaller. Commit one kind before you start the next: two kinds of edit in one file cannot be split into two commits afterwards without an interactive tool.

- **Records**: give each a date-first name, put it beside the living page it feeds, and list it in that page's index.
- **Moves**: every move goes through `python3 -I "$HK/scripts/move_docs.py" <repo> moves.tsv` (`old<TAB>new` on each line; it changes nothing without `--apply`). Fix each path user it reports, and those it cannot see ([moves.md](moves.md)), **in the same commit**. Run the tests they belong to, and every test that scans docs.
- **Splits and merges**: before a split, copy the whole page to `archive/<date>-before-split/`, and link the copy once. Write each new home first, then cut its source down to a link: a run stopped between the two leaves the fact in two places, never in none.
- **Names**: write the glossary first: the gate then lists each old name that is left.
- **The agent file**: call the Skill tool with `mattpocock-skills:writing-for-agents` before the write, then write the file by [standard.md](standard.md), "The agent file". Here too, each fact you cut goes into its home first.
- **Fill-in** (First run, for each document the owner said to fill in or fold; after the moves, which put the existing facts in their homes): follow kiss-docs's steps from the plugin folder. Missing pages, a missing FSD and an old FSD: `$HK/../kiss-docs/references/back-fill.md`. A built change FSD: the fold in `$HK/../kiss-docs/SKILL.md` (its fsd job); the owner's step-4 "built" is the fold's "merged" answer, so the fold asks no second question, and its other rules hold. Then link each new page from the map, and replace its "not written yet" line. The owner types no command.

Done when every commit left the suite green.

### 6. Gate
Copy `$HK/scripts/check_docs.py` into the repo as `tools/check_docs.py`: the project owns its copy, never a path into this skill (that path changes with each version). Fill in its `CONFIG`. When the product itself is Markdown, such as skills or prompts, add its folders to `agent_files` as patterns (`skills/*`; a plain folder name matches nothing there): links and names are checked, and no status line is asked.

Add it to the suite: a test that runs `python3 -I tools/check_docs.py <repo>` and expects exit 0, plus one that runs its `--selftest`. The repo's own rules (lint, layering, "every selftest is collected") bind the copy too. When the repo has a facts file (`.kiss/project.md`), write the gate's command on its `Docs gate:` line.

The selftest proves each check, but not your `CONFIG` or the new test. So plant a broken link in a living page, and an old name when the repo has a glossary. See the suite go red on each, then revert the plant.
Done when the gate passes on the repo and the suite went **red** on each plant.

### 7. Verify once
Run the full suite and the gate on the exact commit you merge or tag. Check everything that serves or packs docs: served pages, release packs, generated sites.

Run each setup, build, test and lint command the agent file names, as written, in a clean clone of that commit: each must exit as the file says. A command that changes a system outside the clone (a deploy, a migration, a push), or starts, stops or rebuilds a local service that other work shares (a container, a database), is checked by reading only.

Then run the routing test ([routing.md](routing.md)): a page that moved keeps every stale line it had. When you cannot start fresh readers, say that the routing test did not run: the run is then not done.
Done when the gate is green on that commit (a One page run in a repo with no gate: the report has no `size`, link, anchor or name line for a page the run touched), each command of the agent file ran as written, the routing test passed, and no topic has more than one home.

### 8. Fold back
Write down what the run taught, where it belongs:
- A lesson about the project (a trap, a path user, a convention) goes into the project's facts file (`.kiss/project.md`), or the repo's agent instructions file when it has none.
- A lesson about this skill (a step, rule or script that was wrong, missing or useless) goes to the KISS owner as file, line and new text (in the feedback block when the feedback mode is on).

Done when each lesson of the run is in one of the two.

### The report
Start the First run's report with one line per step (1 to 8): its Done line, and met or not met, with the reason when not met. Then the results, each count with its denominator: the inventory and the gate before and after, the suite, the routing totals.

!`python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" 9 kiss-housekeeping`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS plugin folder>/rules/feedback.py 9 kiss-housekeeping` and follow what it prints.)

## Upkeep

- **U1.** Apart from `CONFIG`, the project's `tools/check_docs.py` equals the master: `diff "$HK/scripts/check_docs.py" tools/check_docs.py`. When any other line differs, copy the whole master over it, then put the project's `CONFIG` assignment back (the last one; Python's `ast` gives its lines). When the project's gate is not `tools/check_docs.py` (for example a committed copy of the skill), report how it differs from the master, and replace it only on the owner's word. Run the gate after U2 and U3, and fix each failure and each `size` warning at its home ([standard.md](standard.md), "One home per fact" and "The agent file").
- **U2.** Read each living page that the change touched against what changed, and the agent file when the change touched a command, rule or trap it states. Make it true. Set `Reviewed` to today only on a page read in full against the change, also when no line changed. A page read in part keeps its old date: say so in the report. A date an implementer set is no review: that page gets the full read. A page reviewed today that changed again needs only a read of the new change. A test can read a string from a page (search the tests for the page's file name): that string is a pointer like a path. For a page too long to read in one pass, parallel subagents pay off, one per section and at most 8 at once: each returns the exact old text, its replacement, and the file and line that show it, and you check each one against the code before you apply it.
- **U3.** Put each new page where [standard.md](standard.md) "Where a new page goes" says.
- **U4.** When the map changes, or an outside document (a spec, an audit, a stakeholder's questions) arrives to be checked against the system, run the routing test ([routing.md](routing.md)) on what changed or what the document claims. Fix each wrong answer at its home.
!`python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" U5 kiss-housekeeping`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS plugin folder>/rules/feedback.py U5 kiss-housekeeping` and follow what it prints.)
