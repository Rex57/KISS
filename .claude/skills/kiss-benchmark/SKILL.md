---
name: kiss-benchmark
description: Measure a model, an effort level or a change of KISS on real tickets with hidden checks, compare it with the last results, and turn a finished run's ticket into a new task. KISS repo only.
disable-model-invocation: true
allowed-tools: Bash(python3 -I "${CLAUDE_SKILL_DIR}/../../../rules/feedback.py" *)
---

# KISS benchmark

You measure; the owner decides what KISS changes. `B` is the folder `bench/` at the KISS repo root: read `$B/README.md`
once, and the usage text of `$B/bench.py`. Run every command from the repo root. A run starts paid Claude Code sessions, so
it waits for the owner's yes.

Pick the job from the request: **Test** (a new model, an effort level, a changed prompt or rule, a new Claude Code build),
**New task**, or **New computer**. No word: ask which one, with your recommendation.

## Test

1. **The question.** Write it in one sentence, with the control it is measured against (the last released tag, unless the
   owner names another). An arm is a name of `$B/arms.json` or any git ref of this repo, so a change of KISS is measured
   from its branch. Change one thing at a time. Done when the control, the arms, the setups and the tasks are named.
2. **Prove the graders:** `python3 -I bench/bench.py check`. Done when every task fails on its old code and passes on HEAD.
3. **The plan, before any run:** in `$B/results/<experiment>/plan.md`, the rule that decides, with its limits as numbers (for
   example: ticket checks not lower; edge cases at most 3 points lower; minutes or cost at least 15% lower), and 3 rounds
   or more for each cell. The rule does not change after the first run. Then show the owner the number of runs and the
   cost, from the dollars per run in `$B/report/result.md`, and wait for the yes. Done when the owner said yes.
4. **Run** each round with its cap, in the background, with `KISS_LAB` set to a folder in no git repo. Start nothing else
   that needs the processor until the last run ends: the minutes count. Done when every planned run has its line.
5. **Grade and read:** `grade`, then `report <experiment> <control arm>`. Read every failed check and every "look at" entry
   before you trust a number: a run that read this repo or an installed KISS is void, and a check that fails for a right
   answer is a fault of the grader (correct it, prove it, `recheck`). Compare pairs, never two averages of other tasks. Name
   a difference inside the spread "no clear difference". Done when each odd entry has its cause.
6. **The verdict:** apply the plan's rule as written. Tell the owner: keep, change or drop, the numbers, and what the test
   does not show. A change of KISS then goes through its own run, never from here.
7. **The public page:** `publish <experiment> "<title>" "<note>"` writes the averages into `$B/report/result.md`. The command refuses
   paths, addresses and private words, and it refuses to write when `.kiss/leak-words.txt` is missing; read the page
   yourself too. Commit it by its path. Done when the page holds this
   experiment and no word about a person, a device or another project.
8. **Clean:** `clean <experiment>`. Done when its work folders and its session folders are gone, and no other.

## New task

A task keeps its worth only while models do not know it, so add one from time to time, and always when every arm passes
every check. Take a ticket of a finished KISS run whose review found real faults.

1. `$B/tasks/<name>/ticket.json`: the ticket's title, spec, acceptance lines, files, symbols and decisions, and `base`, the
   commit before it was built. Add each name and exit code that a check needs: the agent must be able to know it.
2. `$B/tasks/<name>/check.py <checkout>` prints the list of checks. `must`: one or more for each acceptance line. `deep`: the
   faults that the reviewers found later, and other edge cases that the spec covers. Test behaviour through the command or
   the mod's events, never a wording that the ticket does not give.
3. Prove it (step 2 of Test), then one paid run on the owner's yes, to see that the ticket says enough.

Done when the old code fails it, the finished code passes every check, and the README's table names it.

## New computer

1. `claude` is logged in, `git`, `tar` and Python 3.9 or later are there, and the plugins and CodeGraph are set up as
   `kiss-doctor` says. Works on macOS and Linux (WSL too); not on Windows itself.
2. Start `claude` once in the `KISS_LAB` folder and accept the trust question: in a folder that is not trusted, Claude Code
   reads no AGENTS.md.
3. `python3 -I bench/bench.py --selftest` and `check` pass.

Compare minutes only between runs of one computer. Checks and cost compare across computers.

!`python3 -I "${CLAUDE_SKILL_DIR}/../../../rules/feedback.py" 9 kiss-benchmark`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS repo>/rules/feedback.py 9 kiss-benchmark` and follow what it prints.)
