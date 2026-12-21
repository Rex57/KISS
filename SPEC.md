# SPEC: the rules that must hold

> Status: draft · Owner: Rex57 · Reviewed: 2026-12-21

Commit: 0b0c4b0c964c.

## For the owner: confirm each rule

This page is a proposal. Each rule was read out of the code, the skill texts and the tests, so each one is marked
inferred. The owner confirms, changes or drops each rule. When every rule has an answer, the status becomes current.

- **Held by** says what keeps the rule. A script or the mod refuses in code. A skill text only tells an agent.
- **Test** names the check that fails when the rule breaks, or "none". How to run them: [run-the-tests.md](docs/operations/run-the-tests.md).
- **Basis** cites the lines that hold the rule first, then the lines of its test.

Other pages: what KISS does for a user is in the [FSD](docs/reference/kiss-fsd.md), the parts are in
[ARCHITECTURE.md](ARCHITECTURE.md), and why a rule exists is in the [decision log](docs/decisions.md).

## The owner's word

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-1 | KISS never pushes, tags, releases or opens a pull request without the owner's yes for that act; SPEC-2 is the one exception. | skill text | the reviewer's "no git remote" line: `prompt.py --selftest`; the rest: none | (inferred: skills/kiss-harness/SKILL.md:216-220, skills/kiss-harness/references/close.md:45-46, 82-84, skills/kiss-harness/templates/implementer.md:7, skills/kiss-mini/SKILL.md:89-91, skills/kiss-harness/scripts/prompt.py:536) |
| SPEC-2 | A remote proof may push only a test branch, and only on the owner's yes for this run or a standing yes for that one repo on that one host. | `proof.py`, before the project's command starts | `proof.py --selftest`, the permission cases | (inferred: skills/kiss-harness/scripts/proof.py:136-159, 220-222, 353-378, 400-414, skills/kiss-harness/references/remote-proof.md:6-14) |
| SPEC-3 | A run moves main only after the merge gate (the owner's "merge", or `Merge: after a green close` in the facts file), and only by a fast-forward to a commit that passed its checks. | skill text | none | (inferred: skills/kiss-harness/SKILL.md:218-220, skills/kiss-harness/references/close.md:47-57, skills/kiss-harness/templates/project.md:32-33) |
| SPEC-4 | In kiss-mini only the owner's press in the pane merges, pushes or opens a pull request; the same act by a worker is denied, also when the guard itself fails. | the mod | the mod's tests on a worker's push, on GitHub tools and on messages that ask for a delivery | (inferred: mods/kiss-mini/register.tsx:818, 1085, 1191-1198, mods/kiss-mini/mini.test.tsx:468-478, 583-606, 2071-2077) |
| SPEC-5 | Only the owner answers a worker that waits; a message from an agent never counts as the owner's word. | the mod (an answer needs the task's key); skill text for a run | the mod's ANSWER test | (inferred: mods/kiss-mini/register.tsx:1129-1142, skills/kiss-harness/references/side-tasks.md:24-25, mods/kiss-mini/mini.test.tsx:1974-1981) |
| SPEC-6 | Setup runs only the items the owner picked from the plan they saw, never a `sudo` command, and never writes a shell profile. | `doctor.py` | `doctor.py --selftest`: a wrong answer, a `sudo` item, a plan that changed | (inferred: skills/kiss-doctor/scripts/doctor.py:691, 755-762, 785-786, 1248-1251, 1261-1264, 1268-1273) |

## Data safety

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-7 | A file, a store or a git answer that cannot be read is unknown, never empty: the script stops, or keeps what is there. | each script and the mod (gaps: see the open questions) | the selftests of `proof.py` and `guard.py`; the mod's tests on a failed git | (inferred: skills/kiss-harness/scripts/proof.py:30-39, 329-348, skills/kiss-dream/scripts/guard.py:60-79, 137-164, 281-301, skills/kiss-doctor/scripts/doctor.py:509-517, mods/kiss-mini/register.tsx:442-446, 865-872, mods/kiss-mini/mini.test.tsx:1181-1193, 2752-2762) |
| SPEC-8 | A settings file, an instructions file or a run's record is replaced whole (a temporary file, then a rename), and `doctor.py` first makes a backup beside the user's file. | `doctor.py`, `metrics.py`, `proof.py`, `prompt.py` | `doctor.py --selftest` and `metrics.py --selftest`: a write that fails | (inferred: skills/kiss-doctor/scripts/doctor.py:256-275, 496-545, 989-997, skills/kiss-harness/scripts/metrics.py:757-767, 974-982, skills/kiss-harness/scripts/proof.py:61-68, skills/kiss-harness/scripts/prompt.py:162-172) |
| SPEC-9 | No note of an agent's memory changes while another consolidation holds the lock, or after another writer changed a note; the lock itself is never touched. | `guard.py`; skill text sends every write through it | `guard.py --selftest` | (inferred: skills/kiss-dream/scripts/guard.py:98-134, 201-258, skills/kiss-dream/SKILL.md:24-36) |
| SPEC-10 | kiss-dream moves memory files and transcripts to the Trash and does not delete them; an old note moves only after a second agent's loss check. | `guard.py move`; skill text for the order | `guard.py --selftest`, the move only | (inferred: skills/kiss-dream/scripts/guard.py:121-134, 259-261, skills/kiss-dream/SKILL.md:14-15, 77-84, 100-108) |
| SPEC-11 | The file tools and the git writes of a kiss-mini code worker stay in its own worktree. | the mod; its known limits are named in the code | the mod's guard tests | (inferred: mods/kiss-mini/register.tsx:1172-1189, mods/kiss-mini/mini.test.tsx:625-652, 730-741, 751-758, 2454-2465) |
| SPEC-12 | A finished task's or run's worktree that holds uncommitted files stays until the owner says what to do. | the mod, when it sees a merge; skill text at a run's close | the mod's test of a merged task with changes | (inferred: mods/kiss-mini/register.tsx:615-624, skills/kiss-harness/references/close.md:58-66, mods/kiss-mini/mini.test.tsx:2110-2120) |
| SPEC-13 | The mod removes a task's folder only 7 days after the task ended, only when the task holds no worktree or branch, and only at the exact path form of a task folder. | the mod | the mod's prune tests | (inferred: mods/kiss-mini/register.tsx:391-412, mods/kiss-mini/mini.test.tsx:808-820, 3002-3009) |
| SPEC-14 | The docs mover changes nothing without `--apply`, and refuses a move onto a file that exists. | `move_docs.py` | the dry run: `move_docs.py --selftest`; the refusal: none | (inferred: skills/kiss-housekeeping/scripts/move_docs.py:44-46, 119-121, 202-204) |
| SPEC-15 | No docs page that exists is overwritten without the owner's yes; a replaced page goes to `archive/`. | skill text | none | (inferred: skills/kiss-docs/SKILL.md:47, skills/kiss-docs/references/back-fill.md:45-46, skills/kiss-housekeeping/standard.md:173) |
| SPEC-16 | kiss-code-clean changes no tracked file and never runs the repo's code; its list never replaces an older list. | skill text; `rank.py` for the list | none | (inferred: skills/kiss-code-clean/SKILL.md:14-17, skills/kiss-code-clean/scripts/rank.py:71-78) |

## Honest results

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-17 | The metrics line of a run is refused unless the last full check is a pass at the worktree's HEAD. | `metrics.py --record` | `metrics.py --selftest`, the refusals | (inferred: skills/kiss-harness/scripts/metrics.py:624-646, 697-701, 983-1010) |
| SPEC-18 | A remote proof is a pass only on exit 0; an open proof, or a failed one at HEAD, holds the close, and after a "could not run" only a local full check counts. | `proof.py` and `metrics.py --record` | both selftests | (inferred: skills/kiss-harness/scripts/proof.py:162-176, 216-219, 299-312, 322-327, skills/kiss-harness/scripts/metrics.py:647-660, 1011-1038) |
| SPEC-19 | After the freeze, only `passes` may change in a run's tickets. | `tickets.py check` | `tickets.py --selftest` | (inferred: skills/kiss-harness/scripts/tickets.py:80-87, 198-201) |
| SPEC-20 | A kiss-mini code task is not ready while its worktree has uncommitted files; a report that lacks an acceptance check goes back once, and then names that check. | the mod | the mod's tests of a report that is sent back | (inferred: mods/kiss-mini/register.tsx:533-557, mods/kiss-mini/mini.test.tsx:2813-2866, 3070-3086) |
| SPEC-21 | A stop stands: a report that comes later is marked late, and the task stays failed. | the mod | the mod's late-report tests | (inferred: mods/kiss-mini/register.tsx:459-463, 513, 548-550, mods/kiss-mini/mini.test.tsx:1725-1755) |
| SPEC-22 | The caller check names what it did not check (a failed search, a name past its time, a language it does not cover) and never counts it as zero. | `callcheck.py` | `callcheck.py --selftest` | (inferred: skills/kiss-harness/scripts/callcheck.py:66-71, 190-196, 210-213, 270-277, 553-563) |
| SPEC-23 | A subagent's report is saved only when its last message is an answer, not an API error. | `metrics.py --last` | `metrics.py --selftest` | (inferred: skills/kiss-harness/scripts/metrics.py:748-753, 1286-1293) |
| SPEC-24 | In a back-filled docs page each claim has its mark, and each cited line exists at the page's commit. | skill text for the marks; `cite.py` for the lines | `cite.py --selftest` | (inferred: skills/kiss-docs/references/back-fill.md:26-38, skills/kiss-docs/scripts/cite.py:45-75, 96-120) |

## The plugin

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-25 | The same skills work on Claude Code, Codex, Gemini CLI and Antigravity, and the four manifests carry one version. | the manifests; skill text for each agent's own tools | none compares the four versions | (inferred: .claude-plugin/plugin.json:3, .codex-plugin/plugin.json:3, 19, gemini-extension.json:3, .antigravity-plugin/plugin.json:5, skills/kiss-harness/references/agents.md:3-12, .claude/skills/kiss-check-update/SKILL.md:44) |
| SPEC-26 | Every script needs only Python 3.9 or later and its standard library; only the optional PDF job uses other packages. | the import lines; `doctor.py` checks the version | none | (inferred: skills/kiss-doctor/scripts/doctor.py:23, 361, skills/kiss-harness/scripts/cgcallers.py:29-42, skills/kiss-housekeeping/SKILL.md:26, skills/kiss-docs/references/pdf.md:16-19) |
| SPEC-27 | A skill of another plugin that is not installed never stops a run: the step does what its "Without it" column says. | skill text; the plugins are optional dependencies | none | (inferred: skills/kiss-harness/SKILL.md:17-35, skills/kiss-mini/SKILL.md:26-37, skills/kiss-code-clean/SKILL.md:19-25, .claude-plugin/plugin.json:28-31) |

## The public repo

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-28 | The feedback block exists only when `KISS_FEEDBACK` is exactly `1`. | `rules/feedback.py` | `feedback.py --selftest` | (inferred: rules/feedback.py:20-22, 39-40) |
| SPEC-29 | A feedback block never holds a project's name, a path of the machine or the project, code, data, a project URL or a secret. | skill text: the rule is printed with the step | `feedback.py --selftest` checks only that the rule is printed | (inferred: rules/feedback.md:20-23, rules/feedback.py:37) |
| SPEC-30 | No secret goes into a memory note or a kiss-mini brief, and a reviewer never prints one. | `check_memory.py` for notes; skill text for the rest | `check_memory.py --selftest` | (inferred: skills/kiss-dream/scripts/check_memory.py:20, 61-62, 76-77, 133-134, skills/kiss-mini/references/handoff.md:50, skills/kiss-harness/templates/reviewer.md:3) |

## Open questions for the owner

1. **SPEC-7, run.json.** `prompt.py start` and `prompt.py wait` read a damaged `run.json` as an empty one. Then `wait`
   writes a file with no start time and no worktree. Must they stop? (confirmed: skills/kiss-harness/scripts/prompt.py:184-191, 207-215)
2. **SPEC-7 and SPEC-12, a failed git status.** When the mod sees a merge and `git status` in the worktree fails, the
   empty output counts as clean, and the forced remove runs. Must it keep the worktree? (confirmed: mods/kiss-mini/register.tsx:142, 617-627)
3. **SPEC-12, the owner's press.** Merge, Push and Draft PR remove the worktree by force, "whatever it holds". The skill
   text for an agent without the mod says never to use `--force`. Which rule holds? (confirmed: mods/kiss-mini/register.tsx:906-909, skills/kiss-mini/SKILL.md:91-93)
4. **SPEC-11, a question task.** Its file tools are denied, but its Bash commands can still write in the owner's
   checkout. Is that limit accepted? (confirmed: mods/kiss-mini/register.tsx:1088-1094, mods/kiss-mini/mini.test.tsx:2091-2097)
5. **SPEC-2, the branch.** The project's own command does the push, and no script sees which branch it pushes. The pattern
   is only compared with the main branch's name. Is the text rule enough? (confirmed: skills/kiss-harness/scripts/proof.py:144-158, skills/kiss-harness/references/remote-proof.md:6-9)
6. **Rules that only a skill text holds** (SPEC-1, SPEC-3, SPEC-15, most of SPEC-10 and SPEC-16). The README says that a
   guard that protects data is a script. Which of these need one? (inferred: README.md:59-60)
7. **SPEC-25.** Must a test compare the four versions? (inferred: skills/kiss-harness/scripts/prompt.py:139-147)
8. **The public repo.** The leak scan before a release is named only by a facts file that git ignores. Must the repo hold
   it as a script? (inferred: .claude/skills/kiss-check-update/SKILL.md:36-37)
