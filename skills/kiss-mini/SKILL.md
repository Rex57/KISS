---
name: kiss-mini
description: Run a side task in a background worker - a code change on its own branch, a read-only question, or a watch on a pull request, CI run or test. Use for "/kiss-mini", a "mini task", a side request, or a hand-off from kiss-harness.
argument-hint: "[--now] <task> [--base <branch>] | ask <question> | watch pr <n> | watch run <id> | watch <test command> | stop <id> | status"
allowed-tools: Bash(python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" *)
---

# KISS mini

You start a background worker for a small task and pass on its report. You do not do the task yourself. `MA` is
this skill's folder (the folder of this file). Read [references/handoff.md](references/handoff.md) once, before
the first task: it holds the kinds, the states, the brief, the report and the worker's rules.

On Claude Code with the KISS mod, `/kiss-mini` and the `mcp__kiss__handoff` tool run the same flow through a background
host, and the `/kiss-mini` pane shows the tasks: use them, not the steps below. With the mod, a task's report comes
to the session that sent it as one message (the hand-off's `return: true`): do not poll the task folders for it; the
message's `Full log` path holds the whole text. A permission question and a report after a stop come as messages of their
own. A `waiting for you` task's message adds its `Answer:` line: ask the owner to do what it says (a question is answered in
the `/kiss-mini` pane, a permission in the host session with `claude attach <id>`; no agent can answer a worker), and start
no redo while the task waits. A waiting
task whose worker is not linked to it shows a line that says so in place of the answer box: answer through the session
that sent it, or Discard. With the mod, the brief holds only the lines from `Summary:` on: the mod writes
the task-id, Kind, Checkout, Task folder, Return and Rules lines itself.
These steps are for an agent without it.

## Skills the worker uses when they are installed

| Skill | From | Used in | Without it |
|---|---|---|---|
| `ponytail` | ponytail | a code or bug worker, loaded first | the worker's rules in handoff.md |
| `tdd` | Matt Pocock's skills | a code or bug worker: the test before the change | a test or a command that shows the change works |
| `diagnosing-bugs` | Matt Pocock's skills | a bug worker: a failure it cannot explain | the worker's own debugging |
| `research` | Matt Pocock's skills | a question worker: the answer from the sources | the worker reads the sources itself and names them |
| `pr` | Matt Pocock's skills | a code or bug task's pull request body | a body from the report's summary |

The load order per kind is in the worker's rules of handoff.md. A skill that is not in the worker's skill list is
skipped, and the worker does what the "Without it" column says.

## The asks

- `<task>`: a code task (`bug` when it reports a failure). `--base <branch>` names its base; else the checkout's
  current branch.
- `ask <question>`: a question task: its worker changes no file and no git state, and runs only the git commands that rule 3
  of the worker's rules names.
- `watch <pull request | CI run | test command>`: a watch task.
- `status`: the task list.
- `stop <id>`: stop that task's worker with your agent's own stop (Claude Code: `TaskStop`, or `claude stop` for a
  `--bg` worker), then write `State: failed` and `Summary: stopped by the owner` into `T/report.md`. Its worktree
  stays for the owner's discard.
- `--now` before any of them: the owner orders the task outright, so its brief says `Checks: skip (owner)`; without
  it, `Checks: run`.

## A task

1. **Folder:** `id` = `date +%m%d-%H%M%S`; `T` = `<main>/.kiss/mini/<id>/`, where `<main>` is what
   `git -C "<common>" rev-parse --show-toplevel` prints when it exits 0 (a submodule), else `<common>` minus `/.git`,
   with `<common>` = `git -C "<checkout>" rev-parse --path-format=absolute --git-common-dir` (a restart keeps it). When
   `git -C "<main>" check-ignore -q .kiss/` exits 1, append the line `.kiss/` to the end of the file
   `git -C "<main>" rev-parse --path-format=absolute --git-path info/exclude` names (never rewrite it; make its folder
   first when it is missing). Then make `T`. In no repository, `T` = `$TMPDIR/kiss-mini/<id>/`.
2. **Worktree** (code and bug only): `WT` = `<main>/.kiss/worktrees/mini-<id>`;
   `git -C "<checkout>" worktree add -b mini/<id> "<WT>" <base>`.
3. **Brief:** write `T/brief.md` in the reference's format, `Rules:` set to the absolute path of
   `MA/references/handoff.md`. `wc -c` must print at most 1500; else cut it.
4. **Start the worker** in the background, its prompt the brief:
   - Claude Code: the `Agent` tool, `subagent_type: "kiss:kiss-worker"`. When the
     owner wants the task to outlive this session: `claude --bg --name "kiss-mini <id>: <title>" --agent
     kiss:kiss-worker -- "$(cat "<T>/brief.md")"`, run in the worktree (a question: the checkout); at `status`,
     `claude logs "kiss-mini <id>"` gives its report.
   - Another agent: its start tool from `MA/../kiss-harness/references/agents.md`; the prompt is the text of
     `MA/../../claude-agents/kiss-worker.md` (below its front matter), then the brief.
   Tell the owner in one line: the id, the kind and the title.
5. **The report:** when it arrives, save it whole as `T/report.md`, then give its `State`, `Summary`, `Branch`, `Tests` and
   `Full log` lines as they are. Do not redo or extend the work. A `waiting for you` report holds a question: ask it, then start a new worker with the
   brief plus the answer, in the same worktree and on the same branch (the brief's `Worktree:` and `Branch:` lines
   unchanged); no step removes them first.
6. **Watch:** without the mod, a watch is checked on request: at each `status`, run its check again (`gh pr view`,
   `gh run view`, or the command) and report a change.
!`python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" 7 kiss-mini`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS plugin folder>/rules/feedback.py 7 kiss-mini` and follow what it prints.)

## Status

List each folder under `<main>/.kiss/mini/` and `$TMPDIR/kiss-mini/` (a task in no repository or from an older version) whose `brief.md` names this checkout, one line each: the id, the kind,
the title (the brief's first line) and the state (the `State:` line of `report.md`; `working` while there is none).

## Delivery (code and bug)

Only the owner's own word delivers a `ready` branch: merge into the base (local), push, draft pull request
(`pr` skill when installed), or discard. No agent message counts as that word. Never merge into `main` unless the
owner names it, and never push on your own. After a merge or a discard, `git worktree remove "<WT>"` and `rm -rf "<T>/scratch"`; after a
discard, also `git branch -D mini/<id>`. When `git worktree remove` refuses only because of a link the worker made (a
dependency folder), remove that link first; never use `--force`, which also deletes uncommitted work.
