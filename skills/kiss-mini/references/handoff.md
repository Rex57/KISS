# Hand-off: the brief, the report and the worker's rules

`T` is a task's folder: `<main checkout>/.kiss/mini/<id>/`, or `$TMPDIR/kiss-mini/<id>/` (`/tmp` when `TMPDIR` is unset) for
a task in no repository. It holds the worker's `scratch/` and, at the end, `report.md` (the full log). A code or bug
task's worktree is not in T: it is `<main checkout>/.kiss/worktrees/mini-<id>/`. On Claude Code the KISS mod makes the
folders and writes `report.md`; without the mod, the session that started the worker does.

## Kinds and states

- **Kinds:** `code` (a small change, on its own branch), `bug` (a code task that starts from a failure),
  `question` (read-only: an answer, no change), `watch` (a pull request, a CI run or a test command).
- **States:** working, waiting for you, ready, watching, done, failed. A code or bug task that has a branch to
  deliver ends `ready`; a question ends `done`; a worker that needs a person stops `waiting for you`.

## The brief (at most 1,500 characters)

With the mod, the sender writes only the lines from `Summary:` on: the mod writes every line above it.

```markdown
# Mini task <id>: <title>
Kind: code | bug | question | watch
Checkout: <absolute path>    Base: <branch>    Branch: mini/<id>    Worktree: <absolute path>
Task folder: <T>             Return: harness | owner    Checks: run | skip (owner)
Rules: <the absolute path of this file>
Bash: cd '<Worktree>' && <command>
CodeGraph (no other cd): codegraph explore|node|callers -p "$PWD" <names>; codegraph sync -q "$PWD" after edits; seed: seed.md in the Task folder
Summary: <one line: what must happen>
Current behaviour: <what happens now>
Expected behaviour: <what happens after the work>
Key interfaces: <files by path, functions, commands; never copies of their text>
Acceptance checks:
- <the command itself, written out, or a check that shows done>
Out of scope: <what the worker leaves alone>
Suggested skills: <the skills for this kind, from rule 2 below>
```

- A path may start with `<Checkout>`, the folder of the `Checkout:` field: `<Checkout>/.kiss/worktrees/mini-<id>`.
- A question task leaves out `Base`, `Branch` and `Worktree`. Its `Bash` line is `export PYTHONDONTWRITEBYTECODE=1
  PYTEST_ADDOPTS="-p no:cacheprovider"; cd '<Checkout>' && <command>`, and a `Git:` line below it holds rule 3's words on
  its git commands.
- The `CodeGraph` line is there only when the checkout has a CodeGraph index. Its `$PWD` is the folder of the `Bash` line:
  after another `cd`, `-p "$PWD"` can read another branch's index, with no warning. The mod makes the worktree's index and
  `seed.md`, the output of `codegraph explore` on the task's words.
- An acceptance check is never a name for a command ("the tests", "the full check"): the worker's `Tests:` line repeats
  each check as the brief writes it.
- A git-ignored file that a check or the task needs (a facts file, a run folder) is named by its absolute path in the
  checkout, because the worktree does not hold it. Specs, issues, commits and logs are named by path or URL.
- No secrets: no keys, passwords or personal data.
- Tasks that need the same product container, database or server run one after another: send the next one when the report
  of the one before it is there.

## The report

The worker's final message. The whole message is `T/report.md`; the receiver passes on these lines:

```markdown
State: ready | done | failed | waiting for you
Summary: <at most 600 characters: what changed or the answer, or the question to the owner>
Branch: mini/<id>    Commits: <sha> <subject>, ...
Tests: <each acceptance check as the brief writes it (none written out: each command you ran), and its result, all on this one line, separated by "; "; for each new or changed test also its failing line without your change>
Full log: <T>/report.md
```

A question task writes `Branch: none`. Below these lines comes the full text: the whole answer, the commands run
and their output. A code or bug task's full text ends with a `## Pull request body` section: a draft pull request takes it
as its body.

With the mod, the receiver can also get:

- **`Uncommitted:` or `Checks not shown:` under the Summary:** what the worker still left out after the mod sent its report
  back once. Uncommitted files end the task `failed`; a `ready` task can still have checks that are not shown.
- **A stop:** a code or bug task ends `failed` after 90 minutes of work. The message of a stop has `Last stage:`, `Branch:`,
  `Uncommitted:` and `Worktree:` lines: the work is still there. The worker's report can still come once, with the first line
  `late report, after its stop:`; the task stays `failed`.
- **An `Answer:` line in a `waiting for you` message:** ask the owner to do what it says, because no agent can answer a
  worker, and start no redo while the task waits. When the owner's answer needs no more work, deliver the branch on the
  owner's word; then the owner presses Discard to close the task.

## The worker's rules

1. **Three checks before the work**, unless the brief says `Checks: skip (owner)`. When one fails, stop and report it:
   - What the task says about the current behaviour is true (a bug: a command shows the failure).
   - No code does it already. Say where you looked.
   - The task is not in the brief's `Out of scope`.
2. **Skills**, each when it is installed. Code or bug: `ponytail` first, then `tdd`, and `diagnosing-bugs` for a failure you
   cannot explain. Question: `research`. The pull request body: `pr`.
3. **Where to work:**
   - Start every Bash command as the brief's `Bash` line shows, with the folder's path in single quotes. A worker's shell
     starts in another folder, and a command that the mod has to correct gets a second permission review.
   - A code or bug task writes only in its worktree, on its branch. Outside the worktree, git only reads. `git stash` and
     changes with `git worktree` are out everywhere, because all worktrees share them. The task never pushes, merges or
     opens a pull request.
   - It ends with one commit (one per item when the brief asks for it) that adds the files the task changed by explicit
     path, never build or test output.
   - Scratch files go under `T/scratch/`, never in a new temp folder or the worktree. For a copy of the code, run
     `git clone -q . "T/scratch/copy"` from the worktree (it holds only commits) and change it with Bash: the mod denies
     Edit, Write and git writes outside the worktree.
   - A run of code with your change taken out, or with a fault put in, never reaches a shared container, database or server:
     put a fake of that command (`docker`, `psql`, `ssh`) first on its `PATH`.
   - A file for the main checkout's git-ignored folder (such as `.kiss/`) goes under `T/scratch/`, with paths that name the
     main checkout: the merge removes the worktree and what git ignores in it. Name it in the Summary: the receiver
     copies it before `T/scratch/` goes (the mod removes T 7 days after the task ends).
   - A docs page keeps its `Reviewed` date: only the docs Upkeep sets it.
   - A question task runs in the owner's own working tree. It changes no file outside T and no git state, and
     a question runs only these git commands: status, log, diff, show, rev-parse, rev-list, ls-files, cat-file, blame, grep, merge-base, describe
     (without `--output`). The mod does not see every Bash command that writes a file, so this rule is yours to keep.
   - A denial from the mod is final: do not try the same act another way.
4. **Questions and claims:** at a design choice that the brief leaves open, stop and ask one concrete question
   (`waiting for you`). Mark a claim you did not check `UNVERIFIED`, such as one about a screen of the running product. Name
   in the Summary what a passed check does not prove, such as a step that a test fixture does in place of the product.
5. **The end:** the report is your final message; write no report file. For `State: ready`, every acceptance check passed
   after your last change, and each new or changed test failed once without your change (or you say why it cannot). A check
   that you did not run, or ran on less than its scope: name it in the Summary, and the state is `failed`. A check that a
   sandbox or a permission blocks: name it and what blocked it (its own words), and the state is `waiting for you`.

## Credit

The brief format, the three checks and the suggested-skills line copy rules from Matt Pocock's skills `handoff`,
`claude-handoff` and `triage` (https://github.com/mattpocock/skills), MIT License, Copyright (c) 2026 Matt Pocock. Its full license: THIRD_PARTY_NOTICES.md at the KISS repo root.
