# The KISS benchmark

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

It answers one question with numbers: does a new model, or a change of KISS, make the work better, faster or cheaper?
The results are in [report/result.md](report/result.md). The skill `/kiss-benchmark`, for work in this repo, runs the steps.

## How it works

1. An agent gets a real KISS ticket and a copy of the code from before that ticket was built, with no history and no remote.
2. It works alone, in a headless Claude Code session. No path and no prompt says that this is a test.
3. Hidden checks grade the result. **Ticket checks** (`must`) test the ticket's own acceptance lines. **Edge cases** (`deep`) are
   mostly faults that KISS's reviewers found later.
4. The same task runs for each arm and setup, several times, and the tables compare the pairs.

| Task | What the agent builds | Checks |
|---|---|---|
| `record` | A damaged run record stops the command and stays as it is | 19 |
| `scan` | A new script that finds private words in commits | 23 |
| `guard` | The kiss-mini mod keeps unsaved files, and a question worker changes no git state | 35 |
| `proof` | A CI proof fails when its command pushed to a wrong branch | 20 |

A second kind tests the reviewer: `reviews/<name>/` holds a finished change with planted faults that its own tests do not see.
`bench.py review mytest reviews/lookup claude-opus-5-6:medium 1 10 v3.1.1,HEAD` gives it to the reviewer of each version. Read the
answers against the list of faults in its `check.py`: a finding counts only when it names the fault, not only its place.

## Run it

```bash
export KISS_LAB=~/kiss-lab                                   # a folder in no git repo
python3 -I bench/bench.py check                              # the graders prove themselves, no paid run
python3 -I bench/bench.py run mytest scan,guard bare,HEAD claude-sonnet-5-6:medium 1 10
python3 -I bench/bench.py grade mytest
python3 -I bench/bench.py report mytest bare
```

On a new computer, first do the steps under "New computer" in [the skill](../.claude/skills/kiss-benchmark/SKILL.md): in a
folder that is not trusted the agents read no AGENTS.md, and with no CodeGraph the KISS arms run without its index.

**A run starts paid sessions**: about 0.5 to 3 dollars each at API prices, or the limits of your plan. The last number is the
cap. `python3 -I bench/bench.py` with no word prints every command.

An arm is a name of `arms.json`, or any git ref of this repo: KISS as it was there. So two versions of KISS compare with
`v3.1.0,v3.1.1`.

## What is where

| Path | What it holds |
|---|---|
| `tasks/` | the tickets, their hidden checks, and the facts file that each agent reads |
| `reviews/` | the changes with planted faults, for the reviewer |
| `arms.json`, `arms/` | the named forms of KISS |
| `bench.py` | runs, grades, compares, publishes |
| `judge.py` | a blind judge: another model scores the diffs by letter |
| `prof.py` | where an agent's time went: the model, or the wait for its commands |
| `report/result.md` | the public numbers |
| `results/` | the raw logs and diffs, on your computer only: git ignores them |

## What the numbers do not say

- The tasks are tickets of this repo: Python scripts and one TypeScript mod. A large repo can answer in another way.
- One run is noise. Trust pairs, and 3 runs or more for each cell.
- The minutes hold the waits for the tests of one computer, so they do not compare between computers.
- The checks are public here. A model that learned them later scores too high: new tasks replace old ones over time.
