# Hand-off: the brief, the report and the worker's rules

The kiss-mini skill, its mod, the `kiss-worker` agent and kiss-harness all read this file. `T` is a task's
folder, `<main checkout>/.kiss/mini/<id>/`: the brief's `Task folder:` line. A code or bug task's worktree is not in T: it is
`<main checkout>/.kiss/worktrees/mini-<id>/`. The main checkout is the work tree of the repository's common git folder, so
a restart keeps both, and `.kiss/` is in the repo's ignore or exclude file. For a task in no repository, T is
`$TMPDIR/kiss-mini/<id>/` (`/tmp` when `TMPDIR` is unset). T holds `brief.md`, a worker's `scratch/` and, at the end, `report.md` (the full log). With the mod,
`report.md` is already there when the report arrives; without it, the receiver of the report writes it (a subagent may not). The mod's prune removes all of T when it forgets the task, 7 days after
the task ends.

## Kinds and states

- **Kinds:** `code` (a small change, on its own branch), `bug` (a code task that starts from a failure),
  `question` (read-only: an answer, no change), `watch` (a pull request, a CI run or a test command).
- **States:** working, waiting for you, ready, watching, done, failed. A code or bug task that has a branch to
  deliver ends `ready`; a question ends `done`; a worker that needs a person stops `waiting for you`.

## The brief (at most 1,500 characters)

With the mod, the brief holds only the lines from `Summary:` on: the mod writes the task-id, Kind, Checkout, Task folder, Return and Rules lines itself.

```markdown
# Mini task <id>: <title>
Kind: code | bug | question | watch
Checkout: <absolute path>    Base: <branch>    Branch: mini/<id>    Worktree: <absolute path>
Task folder: <T>             Return: harness | owner    Checks: run | skip (owner)
Rules: <the absolute path of this file>
Bash: cd '<Worktree>' && <command>
CodeGraph (never cd first): codegraph explore|node|callers -p "$PWD" <names>; codegraph sync -q "$PWD" after edits; seed: seed.md in the Task folder
Summary: <one line: what must happen>
Current behaviour: <what happens now>
Expected behaviour: <what happens after the work>
Key interfaces: <files by path, functions, commands; never copies of their text>
Acceptance checks:
- <the command itself, written out, or a check that shows done>
Out of scope: <what the worker leaves alone>
Suggested skills: <the skills for this kind, from the table below>
```

A worktree or a task folder inside the checkout may be written from `<Checkout>`, as `<Checkout>/.kiss/worktrees/mini-<id>`. A question task leaves out
`Base`, `Branch` and `Worktree`; its `Bash` line is `export PYTHONDONTWRITEBYTECODE=1
PYTEST_ADDOPTS="-p no:cacheprovider"; cd '<Checkout>' && <command>`, and a `Git:` line below it holds rule 3's words on its git commands. The `CodeGraph` line is there only when the checkout
has a CodeGraph index. `W`, the worker's starting folder (`$PWD`), is the worktree (a question: the checkout); the
mod indexes it, and `T/seed.md` holds `codegraph explore -p "W"` on the task's words. Run the commands from that folder: after a
`cd` into the Checkout, `-p "$PWD"` reads the base branch's index, with no warning. Read code with `codegraph explore|node|callers -p "W"` (one
function: `codegraph node -p "W" <name>`, never grep plus `sed -n`), and run `codegraph sync -q "W"` after edits. Point to specs, issues, commits and logs by path or
URL; do not copy them in. Each acceptance check is the command itself, written out, never a name for one ("the tests",
"the full check"); a git-ignored file a check or the task needs (a facts file, a run folder) is named by its absolute
path in the checkout, because the worktree does not hold it. The mod's own brief for an owner's `/kiss-mini` knows no
command: its worker writes out the commands it runs in `Tests:`. No secrets: no keys, passwords or personal data. Count the characters before the send.
Tasks that need one shared product container (or one shared database or server) run one after another: send the next one
when the report of the one before it is there.

## The report

The worker's final message, as the brief's `Final message:` line names it: a code or bug task's `State` is ready,
failed or waiting for you, a question's is done, failed or waiting for you. The whole message is `T/report.md`; the receiver passes on these lines:

```markdown
State: ready | done | failed | waiting for you
Summary: <at most 600 characters: what changed or the answer, or the question to the owner>
Branch: mini/<id>    Commits: <sha> <subject>, ...
Tests: <each acceptance check as the brief writes it, and its result, all on this one line, separated by "; "; for a test the brief says fails first, also its failing line on the old code>
Mutants: <each new guard or changed test>: <the mutant and which test fails, or why none can>
Full log: <T>/report.md
```

The `Mutants:` line stays in `T/report.md`; the receiver does not pass it on. A question task writes `Branch: none`, and no `Mutants:` line. Below these lines comes the full text: the whole answer, the commands run
and their output. A code or bug task's full text ends with a `## Pull request body` section, written with the `pr`
skill when it is installed: a draft pull request takes it as its body.

With the mod, three more things can come:

- **Sent back once:** a code or bug task's `ready` report goes back to the worker when its worktree has uncommitted files or
  its `Tests:` line does not hold each acceptance check as written (a `done` report: for uncommitted files only). The second
  time, uncommitted files end the task `failed`, and the message names what is missing under the Summary: `Uncommitted:`,
  `Checks not shown:`.
- **A stop:** a code or bug task ends `failed` after 90 minutes of work (the time it waits for a person is left out). The
  message of a stop has `Last stage:`, `Branch:`, `Uncommitted:` and `Worktree:` lines: the work is still there.
- **A late report:** the report of a stopped worker still comes once, with the first line `late report, after its stop:`.
  The task stays `failed`; its branch and worktree stay for the owner.

## The worker's rules

1. **Three checks before work**, each by its own condition, unless the brief says `Checks: skip (owner)` (the
   owner's `/kiss-mini --now`): verify the claim when the task states a fact about current behaviour (for a bug, run a
   command that shows the failure); search for code that already does it, always (CodeGraph when the repo has an
   index, else a word search), and say where you looked; compare with `Out of scope` when the brief has an
   out-of-scope list (every harness task). When a check fails, stop and report it.
2. **Skills for the kind**, each when it is installed:

   | Kind | Skills |
   |---|---|
   | bug | first load `ponytail`, then `diagnosing-bugs`, then `tdd` |
   | code | first load `ponytail`, then `tdd`, CodeGraph |
   | question | `research` |
   | a pull request body | `pr` |

3. **Where to work:** a code or bug task works only in its worktree, on its branch, and ends with one commit
   (one per item when the brief asks for it) that adds the files the task changed by explicit path, never build or test output (`__pycache__`, `.pyc`,
   `dist/`); it never pushes, merges or opens a pull request. It leaves a page's `Reviewed` date as it is: the close's
   Upkeep sets it after its read. A scratch copy (a mutant, a test copy) goes under `T/scratch/`, never a new temp folder
   or the worktree: `git clone -q . "T/scratch/copy"` from the worktree (a clone holds only commits: commit first, or copy
   your changed files into it); change it with Bash, because Edit, Write and `git init` are denied outside the worktree. A
   mutant never runs a script that can reach a shared container, database or server: put a fake of that command (`docker`,
   `psql`, `ssh`) first on the `PATH` of its run. The mod's guard denies its git command whose folder is
   outside the worktree (git reads such as status, log and diff pass), its `git stash` and `git worktree` changes
   anywhere (both reach every worktree), and its Edit, Write or NotebookEdit outside it,
   with "kiss-mini: a worker writes only in its worktree": commit in the worktree and report, never try again
   elsewhere. Start every Bash command as the brief's `Bash` line shows, with the folder's path in single quotes: a
   worker's shell starts in the host's folder, and the mod puts that prefix before a command without it, which makes
   auto mode review the command again. A code or bug worker's Monitor is denied (its shell command would start
   outside the worktree): use Bash. A question task changes no file in the checkout outside T and no git state: it runs in the owner's own working tree, and
   a question runs only these git commands: status, log, diff, show, rev-parse, rev-list, ls-files, cat-file, blame, grep, merge-base, describe
   (without `--output`). The mod denies every other git command of a question, its Edit, Write and NotebookEdit, and turns off the Python and
   pytest caches; any other Bash command can still write there, so the rule holds without the mod too. A file the task makes for the main checkout's git-ignored folder (such as `.kiss/`) is made in
   the worktree's same folder, with paths that name the main checkout; the receiver copies it over after the merge.
4. **Conduct:** ask one concrete question at a time. Stop at a design choice and ask it. Mark a draft as unfinished.
   A question about a running product: check each claim about its screens in the product itself, or mark the claim
   `UNVERIFIED` in the answer. A test fixture that does a step the product must do (it makes a row, a folder or a setting
   that the product should make) can hide a fault: name it in the Summary as a possible product fault.
5. **Progress:** when the `mcp__kiss__progress` tool is there, call it with `step` n of `total` m as you start each
   step of your plan.
6. **End** with the report as your final message; write no report file. Before it says that no test covers a
   function, run `codegraph callers -p "$PWD" <name>` (when the repo has an index): a selftest in the same file counts.
   In the report's `Mutants:` line, list each new guard and each test whose seam or expected value changed, each with a
   mutant in a scratch copy that makes it fail (one mutant may serve several), or say why none can; when your mutant
   is not the one the brief names, say why. Before `State: ready`, run every acceptance check after your last change:
   a check you did not run, or ran on less than its scope, is named in the Summary, and the state is `failed`. A check that a
   sandbox or a permission blocks is no failure of the work: end `waiting for you`, and name in the Summary the check and
   what blocked it (its own words).
   A worker that ends `waiting for you` keeps its worktree and branch until the owner answers or closes the task
   (Discard): the mod's passes never remove them before that, and its message to the receiver adds an `Answer:` line
   (what the owner does). When the owner's answer needs no more work, the sender delivers the
   branch on the owner's word, then the owner presses Discard to close the task. Without the mod, the receiver's redo worker gets the
   same worktree and branch, and nothing removes them first.

## Credit

The brief format, the three checks and the suggested-skills line copy rules from Matt Pocock's skills `handoff`,
`claude-handoff` and `triage` (https://github.com/mattpocock/skills), MIT License, Copyright (c) 2026 Matt Pocock. Its full license: THIRD_PARTY_NOTICES.md at the KISS repo root.
