# The close (step 10 of a run)

10. **Close**, in this order, after the last fix round. A run that changed the facts file reads W's copy of it in each step
    here, and passes that copy (`PROJECT=W/.kiss/project.md`) in each later `prompt.py` call:
    1. The docs, by the facts file's `Docs gate:` line. A command: load kiss-housekeeping and do its Upkeep U1 to U3
       (U4 when the run changed the map), and report the gate's result. `none (owner declined)`: nothing. No line: ask
       the owner once for a docs First run; a no goes into the facts file as `Docs gate: none (owner declined)`
       (committed by explicit path before the merge gate when git tracks that file), a yes starts it after the gate.
       Then the FSD, only when W has a living FSD (`docs/reference/*-fsd.md`) or the run added a change FSD
       (`docs/design/*-fsd.md`): ask once, "Update the FSD now with kiss-docs?" On yes, follow the harness-close form of
       kiss-docs's fsd job (`skills/kiss-docs/SKILL.md` in the KISS plugin folder) in W; commit by explicit path. No FSD: ask nothing.
    2. **The full check**, yours, at W's HEAD after the docs (the facts file names it; with a `Remote proof:` line, first
       read "In a run", item 5, of [remote-proof.md](remote-proof.md)). Start it only after every agent
       has stopped and the last recheck has nothing to fix: on a shared test container a reviewer's product run fails
       timing tests, and a later fix commit makes it run again. Before it, ask each agent to stop every server and
       watcher it started. Its exit code is the test runner's own (no pipe to `head` or `tail`, or `set -o pipefail`),
       and you read its summary line (passed, failed) before you write the result. When the host it names is down, run the
       form of the last run's `Full check at` line, say so in the new line, and propose the facts-file change in the look
       back. Also run each check the last review lists under `cannot_check` that you can run (a live system only by a
       ruling), and write its result on a line of its own below. Remove the `(draft)` mark from each facts-file Run line the full check ran. Write `Full check at <sha>:
       <result>` (`pass`, or `fail: <what failed>`) into `R/decisions.md`. A failure is a fix round, then this step again.
    3. `ponytail-debt` on `git -C W diff <base>..<head>`: each new `shortcut:` comment with its limit.
    4. **Look back** by [retro.md](retro.md): the candidates for the owner, most severe first
       (a mechanical mistake → a proposed check, a judgement call → a facts-file rule), each a yes/no line in the
       merge gate's questions, with its evidence and your recommended answer; change no product file.
    5. **Later commits:** `git -C W log --oneline <the full-check sha>..HEAD`, before the metrics line (and again at
       the merge gate for any commit made after it). A later commit that changes product code gets the full check
       again and its own `Full check at` line. One that changes only tests, docs or built files gets the build step,
       those tests and the docs gate; on a pass, write `Full check at <HEAD>: pass (after <sha>: build step, <tests>,
       docs gate)`.
    6. One **metrics line**: `Metrics: subagents <n>, fix rounds <n>, rechecks <n>, headless sessions <n>, minutes
       <used> of <budget> (owner wait <n> left out)` (headless sessions: the `claude -p` or `claude --bg` sessions the run starts for tests;
       subagents and kiss-mini workers do not count), given to `python3 -I "$HB/scripts/metrics.py" R --record "<that line>"`: it fills in
       the subagent count from the transcripts and the minutes and the owner wait from `R/run.json` (you type the fix rounds, the
       rechecks and the headless sessions; a typed value of a filled field is replaced, with a note), prints the full
       line (with the tokens per role and the `CodeGraph share (v2)`) and records it in `<repo>/.kiss/runs/metrics.md`, one line
       per run (a rerun of the close replaces the run's line), and saves each subagent tool call in `R/calls.jsonl`
       (the share's evidence after a tidy-up moves the transcripts). It refuses when the last `Full check at` line is not a
       pass at W's HEAD, and while a `Remote proof at` line is open, or failed at that HEAD.
    7. The **merge gate**: each logged item in one table row (the item; its state: done in this run, nothing to fix,
       or fixable; your recommendation) and their count (more than 10 rows: the table goes into `R/merge-gate.md`, and
       the message gives the count, the fixable rows and the path), one row per owner judgement (`Owner approval: D<n>: yes` or
       `open`), the look-back questions, each fix that passed the fix-round cap with no gate (step 9), and each later
       commit with the checks it got. A logged item the owner asks to fix becomes a finding in the next review file and
       a fix round (step 9, the owner's ask), then its recheck, the full check again and this gate again. A push, a pull request or any write to a
       remote is its own gate; `pr` writes a pull request's body.
    8. **The merge**, beside the main checkout, never in it (another session may use MAIN):
       1. `git -C MAIN worktree add --detach <tmp> main` (`<tmp>` in the scratch folder), then `git -C <tmp> merge
          --no-ff <branch>`.
       2. The fork point F is `git -C MAIN merge-base main <branch>` (BASE can be a later commit of the run). When main
          moved since F (`git -C MAIN rev-parse main` is not F): run the build step and the checks of the files both sides
          changed (in `git -C MAIN diff --name-only F main` and in `git -C MAIN diff --name-only F <branch>`) on the
          merge result in `<tmp>`; a built file both sides changed is rebuilt by the build step, never
          merged as text. A failure is a gate.
       3. Move main to that tested commit by a fast-forward only: `git -C <the worktree that holds main> merge
          --ff-only <sha>` (`git worktree list` shows it; usually MAIN), or `git -C <tmp> push . HEAD:main` when no
          worktree holds main. A refusal (MAIN's own changes touch the same files) is a gate: never force it.
       4. Remove the run's worktree and its merged branch, with no question but the two below and never by force. First
          leave W, in a call of its own (`cd "MAIN"`): a shell whose folder is gone runs nothing more. Then:
          - `git -C W status --porcelain`: empty, or only `?? .codegraph/` (the run's index: `codegraph uninit -f "W"` removes it).
            Any other line: W stays, and so does its branch. Name each file to the owner and ask: commit it (then 8.6), or
            drop it (then this step again).
          - `git -C W status --porcelain --ignored`: the remove deletes each git-ignored (`!!`) file with no question. Name to
            the owner each one that no build, install or test step made (a local database, an `.env`), also one inside a
            listed folder, and ask: keep (copy it out of W first) or drop. Build output, dependency folders, caches and
            `.codegraph/` need no question.
          - `find "W" -type d ! -perm -200 -exec chmod u+w {} +` (a read-only folder stops the remove half-way), then
            `git -C MAIN worktree remove "W"`.
          - `git -C <tmp> branch -d <branch>`: in `<tmp>`, because its HEAD holds the merge and MAIN can be on another
            branch. A refusal: the branch stays, and you tell the owner.
       5. `git -C MAIN worktree remove <tmp>`. An interrupted merge leaves `<tmp>`: remove it (`git -C MAIN worktree
          remove --force <tmp>`) and build the merge again from 8.1. main moves only by the fast-forward to the tested
          sha, so a failure after that write leaves main on a tested commit. After `<tmp>`, remove each copy of an agent
          that died: every agent has stopped by now, and such a copy holds only commits and mutants. For each worktree
          that `git -C MAIN worktree list` still shows with a path inside `SCR/`, and only those (never W, MAIN or a
          worktree outside SCR): `find "<copy>" -type d ! -perm -200 -exec chmod u+w {} +`, then `git -C MAIN worktree
          remove --force "<copy>"`.
       6. A commit after the owner's "merge" follows the facts file's `After merge:` line: `ask` (or no line) puts it
          through the merge gate again; `same go for tests and docs` merges a commit that changes only tests, docs or
          built files under the same go once its checks pass, and tells the owner with the undo command (`git -C MAIN
          reset --keep <the main sha before it>`). A product change always asks.
    9. **A tag or a release** is its own gate, also when the owner said "merge": name the work still planned for that
       version, and never move a pushed tag. While it waits for the owner, the open step and its next exact command stand
       in MAIN's facts file.
    10. The last line to the owner: start the next run in a new session (`R/` holds the run's state), or in this
       session when the owner asks for it.
    11. **A follow-up** the owner orders after the merge, in the same run: make W and its branch again at the same path
       from main (step 3), with main's sha as BASE. Its fix rounds go on from the run's numbers, a new budget goes in with
       `prompt.py budget`, and 10.1 to 10.10 run again (a new full check, a metrics line that replaces the run's, a new
       merge gate and merge).
