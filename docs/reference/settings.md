# Settings

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 07de6df506d6.

This page lists what a person can set or must know: environment variables, the lines of the facts file, the fixed limits and the keys of the docs gate. It holds no command text: [commands.md](commands.md) has each command. [data.md](data.md) has each file KISS writes. What the product does is in [kiss-fsd.md](kiss-fsd.md).

KISS has no settings file of its own. Each value below comes from the shell, from the agent's own settings, from the facts file of one project, or from a constant in a script.

## Environment variables

| Variable | Default | Who reads it, and what it does | Mark |
|---|---|---|---|
| `KISS_FEEDBACK` | off; only the value `1` turns it on, any other value or none is off | `rules/feedback.py` prints a skill's feedback step only when it is `1`. `kiss-doctor feedback on` or `off` writes `env.KISS_FEEDBACK` in the Claude Code user settings. | (confirmed: rules/feedback.py:21), (confirmed: rules/feedback.md:3-4), (confirmed: skills/kiss-doctor/scripts/doctor.py:480) |
| `KISS_BIN` | `~/.local/bin` | `kiss-doctor` copies `cgcallers` into this folder. You put the folder on your PATH. | (confirmed: skills/kiss-doctor/scripts/doctor.py:827), (confirmed: skills/kiss-doctor/scripts/doctor.py:569) |
| `KISS_MINI_HOST` | unset | The mod `kiss-mini` treats a session as the background host only when it is `1`. The mod sets it itself, in the `--settings` of the host it starts. Do not set it by hand. | (confirmed: mods/kiss-mini/register.tsx:34), (confirmed: mods/kiss-mini/register.tsx:863) |
| `CLAUDE_CONFIG_DIR` | `~/.claude` | `kiss-doctor` reads the Claude Code settings, `CLAUDE.md` and `rules/` from it. `metrics.py` reads the agent transcripts from it. | (confirmed: skills/kiss-doctor/scripts/doctor.py:102), (confirmed: skills/kiss-doctor/scripts/doctor.py:435), (confirmed: skills/kiss-harness/scripts/metrics.py:74) |
| `KISS_LAB` | `kiss-lab` in the temp folder | The folder that the agents of the benchmark work in. A run refuses one inside a git repo. Only `bench/bench.py` and `bench/judge.py` use it. | (confirmed: bench/bench.py:24) |
| `KISS_BENCH_RESULTS` | `bench/results/` | Where the benchmark's raw results go. | (confirmed: bench/bench.py:23) |
| `CODEX_HOME` | `~/.codex` | `kiss-doctor` reads the Codex `config.toml` from it. | (confirmed: skills/kiss-doctor/scripts/doctor.py:108) |
| `XDG_CACHE_HOME` | `~/.cache` | `kiss-dream`'s guard keeps its backups in `<this folder>/kiss-dream`. The test queue is in `<this folder>/kiss-heavy`, but not on macOS. | (confirmed: skills/kiss-dream/scripts/guard.py:26), (confirmed: skills/kiss-harness/scripts/heavy.py:32-35) |
| `KISS_HEAVY_DIR` | `~/Library/Caches/kiss-heavy` on macOS, else `kiss-heavy` in the cache folder | The folder of the test queue. Set it when an agent's sandbox blocks the default. Every agent of the computer must use the same folder, because one queue serves them all. | (confirmed: skills/kiss-harness/scripts/heavy.py:32-35, 195-198) |
| `KISS_HEAVY_FREE_GB`, `KISS_HEAVY_LOAD` | the computer's own values | For tests: the queue uses these numbers in place of the free memory and the load. | (confirmed: skills/kiss-harness/scripts/heavy.py:38-60) |
| `KISS_HEAVY_INSIDE` | unset | The queue sets it for the command that it starts. A queue call inside that command then starts at once, so it does not wait for its own place. Do not set it by hand. | (confirmed: skills/kiss-harness/scripts/heavy.py:29, 206, 218) |
| `TMPDIR` | `/tmp` | The mod uses `${TMPDIR}/kiss-mini/<id>` for a task that has no repository. The skill text says the same. | (confirmed: mods/kiss-mini/register.tsx:44-45), (confirmed: skills/kiss-mini/references/handoff.md:3-4) |
| `CLAUDECODE` | unset | `kiss-doctor` lists the skills of this checkout as loaded only when it is `1`. | (confirmed: skills/kiss-doctor/scripts/doctor.py:818) |
| `SHELL`, `COMSPEC` | empty | `kiss-doctor` reads the shell name from `SHELL`, else `COMSPEC`. | (confirmed: skills/kiss-doctor/scripts/doctor.py:822) |
| `PATH` | the shell's | `kiss-doctor` prints the PATH it sees. `cgcallers` starts a language server only when its program is on PATH. | (confirmed: skills/kiss-doctor/scripts/doctor.py:828), (confirmed: skills/kiss-harness/scripts/cgcallers.py:46-47) |

`kiss-doctor` finds where `KISS_FEEDBACK` is set in this order: the value of the running session decides; the label names the first of these that holds the same value: the Claude Code user settings, the project's `.claude/settings.local.json` then `.claude/settings.json`, a shell profile `export` line (confirmed: skills/kiss-doctor/scripts/doctor.py:438-466). The shell profiles it reads are `.zshenv`, `.zprofile`, `.zshrc`, `.bash_profile`, `.bashrc` and `.profile` (confirmed: skills/kiss-doctor/scripts/doctor.py:431). For Codex, Gemini CLI and Antigravity it prints the line for you to add, and writes nothing (confirmed: skills/kiss-doctor/scripts/doctor.py:486-493).

## The facts file, `.kiss/project.md`

The harness controller drafts it from a template before the first run, and the owner fills the gaps (confirmed: skills/kiss-harness/templates/project.md:3-5). It lives in the project, not in KISS. [data.md](data.md) has its place among the files KISS writes.

A script reads a line by its first words. The match allows a list mark or bold before the words (confirmed: skills/kiss-harness/scripts/proof.py:96), (confirmed: skills/kiss-harness/scripts/prompt.py:100). A value of `none` or a `<placeholder>` counts as no line for the scripts that use `value()` (confirmed: skills/kiss-harness/scripts/proof.py:94-98). A command line the controller could not run yet ends with `(draft)` (confirmed: skills/kiss-harness/SKILL.md:43).

`tickets.py plan` warns about each of six lines that is missing, for the tickets gate, and `prompt.py start` warns again (confirmed: skills/kiss-harness/scripts/prompt.py:48-51, 235, 238-246), (confirmed: skills/kiss-harness/scripts/tickets.py:920). The third column says what no line means.

| Line | Values | No line means | Read by | Mark |
|---|---|---|---|---|
| `Full check time:` | a whole number of minutes | the budget adds no time for the full check | `prompt.py` budget | (confirmed: skills/kiss-harness/scripts/prompt.py:100-103) |
| `Merge:` | `ask`, or `after a green close` | the merge gate asks | the controller | (confirmed: skills/kiss-harness/SKILL.md:241-242), (confirmed: skills/kiss-harness/scripts/prompt.py:49) |
| `After merge:` | `ask`, or `same go for tests and docs` | a later commit asks again | the close | (confirmed: skills/kiss-harness/references/close.md:78-81) |
| `Flake check:` | `<command> x <n>` | the close starts no flake check | the controller | (confirmed: skills/kiss-harness/SKILL.md:186-189), (confirmed: skills/kiss-harness/scripts/prompt.py:49) |
| `Shared test resources:` | free text; with the words "one at a time" in it, this project's heavy tests never run beside each other | this project's heavy tests may run beside each other | `heavy.py`, `tickets.py plan` | (confirmed: skills/kiss-harness/scripts/heavy.py:98-108, 145-146), (confirmed: skills/kiss-harness/scripts/tickets.py:240) |
| `Heavy tests:` | each command that needs much memory, in backticks, with its GB (`npm run e2e` 4 GB); `browser` stands for the browser check; or `none` | only the checks of a resource that is "one at a time" wait in the queue | `heavy.py`, `tickets.py plan` | (confirmed: skills/kiss-harness/scripts/heavy.py:76-95), (confirmed: skills/kiss-harness/scripts/prompt.py:51), (confirmed: skills/kiss-harness/templates/project.md:23-27) |

These lines are read too, and no warning follows when they are missing.

| Line | Values | No line means | Read by | Mark |
|---|---|---|---|---|
| `Review copy:` | `worktree`, or `clone (<why>)` | `worktree`: a review copy is a detached git worktree | `prompt.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:134-141), (confirmed: skills/kiss-harness/templates/project.md:28-30) |
| `Remote proof:` | a command in backticks, or `none (owner declined)` | nothing runs on CI; the close uses the local full check. `tickets.py plan` offers it at the tickets gate, until this line holds your answer | `proof.py`; the command's exit codes are in [remote-proof.md](../../skills/kiss-harness/references/remote-proof.md) | (confirmed: skills/kiss-harness/scripts/proof.py:281-283), (confirmed: skills/kiss-harness/scripts/tickets.py:221-257) |
| `Remote pushes:` | `ask`, or `standing yes for <host>/<owner/name> <branch pattern>`; a note after it stands in parentheses | `ask`: one yes per run | `proof.py` | (confirmed: skills/kiss-harness/scripts/proof.py:200-218) |
| `Models:` | a model for each role, and an effort | the reviewer gets the strongest model; the implementer gets the next one below it, or the strongest when a ticket is `risky`; with two implementers, the review of each one's work gets the next one below the strongest, and the final review gets the strongest; medium effort | the controller | (confirmed: skills/kiss-harness/references/agents.md:33-40) |
| `Docs gate:` | a command, or `none (owner declined)` | the close asks the owner once | the close | (confirmed: skills/kiss-harness/references/close.md:5-8) |
| `Domain docs` section | `on` or `off` | the harness does not use `domain-modeling` | the controller | (confirmed: skills/kiss-harness/SKILL.md:23), (confirmed: skills/kiss-harness/SKILL.md:46) |
| `Build steps:` | which change needs which build | a side task finishes with no build step | the controller | (confirmed: skills/kiss-harness/references/side-tasks.md:20-21) |
| `Commit trailer:` | the lines a commit ends with, or `none` | no rule is given | the controller | (inferred: the template names it and skills/kiss-harness/SKILL.md:243-244 calls the trailer a routine fact of the file) |
| `Rules a reviewer checks` section | one rule and its file per line | the reviewer has no project rules | the reviewer | (confirmed: skills/kiss-harness/templates/reviewer.md:17) |

The other lines of the template (the test commands, "Start the product for a reviewer", "Traps") are text for the implementer and the reviewer. No script parses them (confirmed: skills/kiss-harness/templates/implementer.md:3). Their no-line meaning is not set by a script (not confirmed: no code or skill text states it).

## Fixed limits

Each limit is a constant. To change one, edit the file.

| Limit | Value | Constant, file | Mark |
|---|---|---|---|
| Run budget, per ticket | 10 minutes for each unit of ticket weight (weight defaults to 1) | `PER_TICKET_S`, `prompt.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:53), (confirmed: skills/kiss-harness/scripts/prompt.py:97) |
| Run budget, reviews and fix rounds | 2 hours | `REVIEW_S`, `prompt.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:53) |
| Run budget, full check | 3 times `Full check time:` (the close and two fix rounds) | `budget()`, `prompt.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:103) |
| Run budget, owner's value | wins over all parts above | `BUDGET` in `run.json` | (confirmed: skills/kiss-harness/scripts/prompt.py:93-95) |
| Context bound of a subagent | 350,000 tokens; from 90 percent the controller hands the work to a new agent | `BOUND`, `metrics.py` | (confirmed: skills/kiss-harness/scripts/metrics.py:70), (confirmed: skills/kiss-harness/scripts/metrics.py:649-651) |
| Tickets in one implementer turn | 3; 2 when the run has more than 8 tickets | `BATCH`, `LONG_BATCH`, `tickets.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:49-50), (confirmed: skills/kiss-harness/scripts/tickets.py:400) |
| Implementers in one run | 2 at most; the second one only when it saves 20 percent or more of the build weight | `SAVES`, `tickets.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:48), (confirmed: skills/kiss-harness/scripts/tickets.py:162-187) |
| Memory that the test queue keeps free | 2 GB, beside the needs of the waiting test and of the running ones | `SPARE_GB`, `heavy.py` | (confirmed: skills/kiss-harness/scripts/heavy.py:28), (confirmed: skills/kiss-harness/scripts/heavy.py:153-155) |
| Load for a second heavy test | below the number of cores | `refusal()`, `heavy.py` | (confirmed: skills/kiss-harness/scripts/heavy.py:150-157) |
| A held place in the test queue | 1800 seconds, then it ends by itself | `HOLD_S`, `heavy.py` | (confirmed: skills/kiss-harness/scripts/heavy.py:28), (confirmed: skills/kiss-harness/scripts/heavy.py:246-251) |
| A full check that is worth an offer of CI | more than 10 minutes | `LONG_CHECK`, `tickets.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:212), (confirmed: skills/kiss-harness/scripts/tickets.py:242) |
| Remote proof time | 3600 seconds; past it the result is "could not run" | `LIMIT`, `proof.py` | (confirmed: skills/kiss-harness/scripts/proof.py:32), (confirmed: skills/kiss-harness/scripts/proof.py:241) |
| Remote proofs that could not run | 2 in a row, 2 of one commit with no stopped proof between, or 1 after which origin did not list its branches; then no more proofs in that run | `spent()`, `proof.py` | (confirmed: skills/kiss-harness/scripts/proof.py:62-67) |
| One test of `run_tests.py` | 600 seconds; past it the test is ended and counts as failed | `LIMIT`, `run_tests.py` | (confirmed: tools/run_tests.py:13) |
| One run of the benchmark | 45 minutes and 12 dollars; four runs at the same time | `LIMIT`, `BUDGET`, `POOL`, `bench.py` | (confirmed: bench/bench.py:27) |
| Caller check, per name | 120 seconds | `LIMIT`, `callcheck.py` | (confirmed: skills/kiss-harness/scripts/callcheck.py:64) |
| Caller lines of a test helper that is gone | 20 in other files; past it, one line with their number. Not for a function in Python or JS/TS | `FEW`, `callcheck.py` | (confirmed: skills/kiss-harness/scripts/callcheck.py:174-196) |
| Language-server pass | 120 seconds | `LSP_LIMIT`, `cgcallers.py` | (confirmed: skills/kiss-harness/scripts/cgcallers.py:48) |
| `kiss-doctor` command | 300 seconds each | `TIMEOUT`, `doctor.py` | (confirmed: skills/kiss-doctor/scripts/doctor.py:709) |
| Least CodeGraph version | 1.6.4; `kiss-doctor` warns about an older one | `CODEGRAPH_MIN`, `doctor.py` | (confirmed: skills/kiss-doctor/scripts/doctor.py:342) |
| Least Python version | 3.9 | the check in `doctor.py` | (confirmed: skills/kiss-doctor/scripts/doctor.py:361) |
| Mini: code workers at once | 3 from the harness, 1 from the owner's own task | `SLOTS` | (confirmed: mods/kiss-mini/register.tsx:26), (confirmed: mods/kiss-mini/register.tsx:789) |
| Mini: code task time | 90 minutes, then it stops | `CODE_MAX` | (confirmed: mods/kiss-mini/register.tsx:23), (confirmed: mods/kiss-mini/register.tsx:719) |
| Mini: brief length | 1500 characters | `BRIEF_MAX` | (confirmed: mods/kiss-mini/register.tsx:88), (confirmed: mods/kiss-mini/register.tsx:1138) |
| Mini: summary length | 600 characters | `SUMMARY_MAX` | (confirmed: mods/kiss-mini/register.tsx:17) |
| Mini: watch check gap | 60 seconds at first and while a CI run is busy; no change doubles it, up to 10 minutes | `WATCH_FIRST`, `WATCH_IDLE` | (confirmed: mods/kiss-mini/register.tsx:20-21), (confirmed: mods/kiss-mini/register.tsx:732-733) |
| Mini: watch life | 24 hours, then it ends as expired | `WATCH_MAX` | (confirmed: mods/kiss-mini/register.tsx:22), (confirmed: mods/kiss-mini/register.tsx:721-723) |
| Mini: keep an ended task | 7 days, then the prune removes it | `KEEP_MS` | (confirmed: mods/kiss-mini/register.tsx:19), (confirmed: mods/kiss-mini/register.tsx:486) |
| Mini: host counted gone | 3 minutes without a beat | `HOST_GONE` | (confirmed: mods/kiss-mini/register.tsx:90), (confirmed: mods/kiss-mini/register.tsx:859) |
| Mini: status refresh | every 30 seconds | `STATUS_EVERY` | (confirmed: mods/kiss-mini/register.tsx:24), (confirmed: mods/kiss-mini/register.tsx:1198) |
| Mini: ended tasks shown | 10, and each one that holds a worktree | `SHOW_ENDED` | (confirmed: mods/kiss-mini/register.tsx:29), (confirmed: mods/kiss-mini/register.tsx:1299) |
| Agent file size (docs gate warning) | 32768 bytes, or `agent_lines` lines | in `check_docs.py` | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:233-237) |

## The docs gate, `CONFIG`

A repo runs its own copy of the gate, `tools/check_docs.py`. Its `CONFIG` holds the keys below. The skill copies the master over the project copy and puts the project's `CONFIG` back (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:7-10). [run-the-tests.md](../operations/run-the-tests.md) says how to run it.

| Key | Default in the master | What it sets | Mark |
|---|---|---|---|
| `map` | `docs/README.md` | the map; it links every living page | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:23) |
| `front_door` | `README.md` | the page that links the map | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:24) |
| `history` | `["archive/"]` | folders of history pages, not checked | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:25) |
| `logs` | `CHANGELOG.md`, `docs/decisions.md` | append-only log pages | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:26) |
| `agent_files` | `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` (root and sub-folders), `.claude/*`, `.kiss/*` | agent pages: links and names checked, no status line | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:27-28) |
| `glossary` | `docs/reference/glossary.md` | its "Old names" column feeds the names check | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:29) |
| `ignore` | `["*node_modules/*"]` | paths the gate skips | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:30) |
| `stale_days` | 120 | a living page not reviewed for this long gets a warning | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:31) |
| `agent_lines` | 200 | an agent file longer than this gets a warning; an old copy without the key uses 200 | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:32), (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:233) |

The selftest uses its own `TEST_CONFIG`, so no edit of `CONFIG` changes it (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:35-39).
