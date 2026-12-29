# SPEC: the rules that must hold

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 6543a6bfa384.

## How to read this page

The owner accepted these rules on 2026-12-21. Each rule was first read out of the code, the skill texts and the tests,
so its basis is marked inferred. A change of a rule needs the owner's word.

- **Held by** says what keeps the rule. A script or the mod refuses in code. A skill text only tells an agent.
- **Test** names the check that fails when the rule breaks, or "none". How to run them: [run-the-tests.md](docs/operations/run-the-tests.md).
- **Basis** cites the lines that hold the rule first, then the lines of its test.

Other pages: what KISS does for a user is in the [FSD](docs/reference/kiss-fsd.md), the parts are in
[ARCHITECTURE.md](ARCHITECTURE.md), and why a rule exists is in the [decision log](docs/decisions.md).

## The owner's word

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-1 | KISS never pushes, tags, releases or opens a pull request without the owner's yes for that act; SPEC-2 is the one exception. | skill text | the reviewer's "no git remote" line: `prompt.py --selftest`; the rest: none | (inferred: skills/kiss-harness/SKILL.md:238-242, skills/kiss-harness/references/close.md:42-43, 82-84, skills/kiss-harness/templates/implementer.md:5, skills/kiss-mini/SKILL.md:83-85, skills/kiss-harness/scripts/prompt.py:845) |
| SPEC-2 | A remote proof may push only a test branch, and only on the owner's yes for this run or a standing yes for that one repo on that one host. The proof fails when its command put the commit on a main branch, on a tag or on a branch outside the yes. | `proof.py`: the yes before the command starts, the branches of origin before and after it. It sees a wrong push and does not stop it. | `proof.py --selftest`, the permission and the wrong-push cases | (inferred: skills/kiss-harness/scripts/proof.py:164-218, 300-350, 612-646, 669-683, skills/kiss-harness/references/remote-proof.md:6-14) |
| SPEC-3 | A run moves main only after the merge gate (the owner's "merge", or `Merge: after a green close` in the facts file), and only by a fast-forward to a commit that passed its checks. | skill text | none | (inferred: skills/kiss-harness/SKILL.md:240-242, skills/kiss-harness/references/close.md:44-54, skills/kiss-harness/templates/project.md:37-38) |
| SPEC-4 | In kiss-mini only the owner's press in the pane merges, pushes or opens a pull request; the same act by a worker is denied, also when the guard itself fails. | the mod | the mod's tests on a worker's push, on GitHub tools and on messages that ask for a delivery | (inferred: mods/kiss-mini/register.tsx:898, 1168, 1276-1283, mods/kiss-mini/host.test.tsx:159-169, 274-298, mods/kiss-mini/tasks.test.tsx:749-755) |
| SPEC-5 | Only the owner answers a worker that waits; a message from an agent never counts as the owner's word. | the mod (an answer needs the task's key); skill text for a run | the mod's ANSWER test | (inferred: mods/kiss-mini/register.tsx:1212-1225, skills/kiss-harness/references/side-tasks.md:24-25, mods/kiss-mini/tasks.test.tsx:652-659) |
| SPEC-6 | Setup runs only the items the owner picked from the plan they saw, never a `sudo` command, and never writes a shell profile. | `doctor.py` | `doctor.py --selftest`: a wrong answer, a `sudo` item, a plan that changed | (inferred: skills/kiss-doctor/scripts/doctor.py:715, 779-786, 809-810, 1274-1277, 1287-1290, 1294-1299) |

## Data safety

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-7 | A file, a store or a git answer that cannot be read is unknown, never empty: the script stops, or keeps what is there. | each script and the mod | the selftests of `prompt.py`, `proof.py` and `guard.py`; the mod's tests on a failed git | (inferred: skills/kiss-harness/scripts/prompt.py:71-86, skills/kiss-harness/scripts/proof.py:45-54, 587-606, skills/kiss-dream/scripts/guard.py:60-79, 137-164, 281-301, skills/kiss-doctor/scripts/doctor.py:533-541, mods/kiss-mini/register.tsx:518-522, 945-952, mods/kiss-mini/discard.test.tsx:398-410, mods/kiss-mini/reports.test.tsx:770-780) |
| SPEC-8 | A settings file, an instructions file or a run's record is replaced whole (a temporary file, then a rename), and `doctor.py` first makes a backup beside the user's file. | `doctor.py`, `metrics.py`, `proof.py`, `prompt.py` | `doctor.py --selftest` and `metrics.py --selftest`: a write that fails | (inferred: skills/kiss-doctor/scripts/doctor.py:267-286, 520-569, 1015-1023, skills/kiss-harness/scripts/metrics.py:816-826, 1046-1054, skills/kiss-harness/scripts/proof.py:84-91, skills/kiss-harness/scripts/prompt.py:205-215) |
| SPEC-9 | No note of an agent's memory changes while another consolidation holds the lock, or after another writer changed a note; the lock itself is never touched. | `guard.py`; skill text sends every write through it | `guard.py --selftest` | (inferred: skills/kiss-dream/scripts/guard.py:98-134, 201-258, skills/kiss-dream/SKILL.md:24-43) |
| SPEC-10 | kiss-dream moves memory files and transcripts to the Trash and does not delete them; an old note moves only after a second agent's loss check. | `guard.py move`; skill text for the order | `guard.py --selftest`, the move only | (inferred: skills/kiss-dream/scripts/guard.py:121-134, 259-261, skills/kiss-dream/SKILL.md:14-15, 70-76, 92-100) |
| SPEC-11 | The file tools and the git writes of a kiss-mini code worker stay in its own worktree. A question worker uses no file tool and runs only git commands that read. | the mod; its known limits are named in the code | the mod's guard tests | (inferred: mods/kiss-mini/register.tsx:1170-1177, 1253-1275, mods/kiss-mini/reports.test.tsx:5-32, mods/kiss-mini/host.test.tsx:300-327, 438-449, 459-466, mods/kiss-mini/reports.test.tsx:495-506) |
| SPEC-12 | A finished task's or run's worktree that holds uncommitted files, or that git cannot read, stays until the owner says what to do. Discard is that word. | the mod, when it sees a merge and after the owner's Merge, Push or Draft PR; skill text at a run's close | the mod's tests of a merged task and of each press | (inferred: mods/kiss-mini/register.tsx:524-534, 702-717, 986-991, skills/kiss-harness/references/close.md:55-63, mods/kiss-mini/reports.test.tsx:75-85, 92-106, 137-155) |
| SPEC-13 | The mod removes a task's folder only 7 days after the task ended, only when the task holds no worktree or branch, and only at the exact path form of a task folder. | the mod | the mod's prune tests | (inferred: mods/kiss-mini/register.tsx:467-488, mods/kiss-mini/discard.test.tsx:44-56, mods/kiss-mini/reports.test.tsx:1014-1021) |
| SPEC-14 | The docs mover changes nothing without `--apply`, and refuses a move onto a file that exists. | `move_docs.py` | the dry run: `move_docs.py --selftest`; the refusal: none | (inferred: skills/kiss-housekeeping/scripts/move_docs.py:44-46, 119-121, 202-204) |
| SPEC-15 | No docs page that exists is overwritten without the owner's yes; a replaced page goes to `archive/`. | skill text | none | (inferred: skills/kiss-docs/SKILL.md:52, skills/kiss-docs/references/back-fill.md:47-48, skills/kiss-housekeeping/standard.md:161) |
| SPEC-16 | kiss-code-clean changes no tracked file and never runs the repo's code; its list never replaces an older list. | skill text; `rank.py` for the list | none | (inferred: skills/kiss-code-clean/SKILL.md:14-17, skills/kiss-code-clean/scripts/rank.py:71-78) |

## Honest results

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-17 | The metrics line of a run is refused unless the last full check is a pass at the worktree's HEAD. | `metrics.py --record` | `metrics.py --selftest`, the refusals | (inferred: skills/kiss-harness/scripts/metrics.py:655-677, 745-749, 1055-1082) |
| SPEC-18 | A remote proof is a pass only on exit 0; an open proof, or a failed one at HEAD, holds the close, and after two "could not run" in a row, or one that leaves unknown what the command pushed, no more proofs run and only a local full check counts. | `proof.py` and `metrics.py --record` | both selftests | (inferred: skills/kiss-harness/scripts/proof.py:62-67, 221-254, 291-313, 528-538, 547-585, skills/kiss-harness/scripts/metrics.py:678-691, 1083-1115) |
| SPEC-19 | After the freeze, only `passes` may change in a run's tickets. | `tickets.py check` | `tickets.py --selftest` | (inferred: skills/kiss-harness/scripts/tickets.py:96-103, 433-436) |
| SPEC-20 | A kiss-mini code task is not ready while its worktree has uncommitted files; a report that lacks an acceptance check goes back once, and then names that check. | the mod | the mod's tests of a report that is sent back | (inferred: mods/kiss-mini/register.tsx:621-645, mods/kiss-mini/reports.test.tsx:827-878, 1082-1098) |
| SPEC-21 | A stop stands: a report that comes later is marked late, and the task stays failed. | the mod | the mod's late-report tests | (inferred: mods/kiss-mini/register.tsx:547-551, 601, 636-638, mods/kiss-mini/tasks.test.tsx:406-436) |
| SPEC-22 | The caller check names what it did not check (a failed search, a name past its time, a language it does not cover) and never counts it as zero. | `callcheck.py` | `callcheck.py --selftest` | (inferred: skills/kiss-harness/scripts/callcheck.py:67-72, 201-207, 223-226, 283-290, 566-576) |
| SPEC-23 | A subagent's report is saved only when it is finished and whole, and an empty report file stops the next step. | `metrics.py --last`, `prompt.py` | both selftests | (inferred: skills/kiss-harness/scripts/metrics.py:778-813, 1353-1389, skills/kiss-harness/scripts/prompt.py:425-431, 796-804) |
| SPEC-24 | In a back-filled docs page each claim has its mark, and each cited line exists at the page's commit. | skill text for the marks; `cite.py` for the lines | `cite.py --selftest` | (inferred: skills/kiss-docs/references/back-fill.md:26-33, 41-43, skills/kiss-docs/scripts/cite.py:53-57, 141-163, 184-208) |

## The plugin

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-25 | The same skills work on Claude Code, Codex, Gemini CLI and Antigravity, and the four manifests carry one version. | the manifests; skill text for each agent's own tools | `prompt.py --selftest` compares the four versions; the rest: none | (inferred: .claude-plugin/plugin.json:3, .codex-plugin/plugin.json:3, 19, gemini-extension.json:3, .antigravity-plugin/plugin.json:5, skills/kiss-harness/references/agents.md:3-12, docs/operations/release.md:18-23, skills/kiss-harness/scripts/prompt.py:1121-1135) |
| SPEC-26 | Every script needs only Python 3.9 or later and its standard library; only the optional PDF job uses other packages. | the import lines; `doctor.py` checks the version | none | (inferred: skills/kiss-doctor/scripts/doctor.py:23, 372, skills/kiss-harness/scripts/cgcallers.py:29-42, skills/kiss-housekeeping/SKILL.md:24, skills/kiss-docs/references/pdf.md:16-19) |
| SPEC-27 | A skill of another plugin that is not installed never stops a run: the step does what its "Without it" column says. | skill text; the plugins are optional dependencies | none | (inferred: skills/kiss-harness/SKILL.md:18-35, skills/kiss-mini/SKILL.md:20-31, skills/kiss-code-clean/SKILL.md:19-25, .claude-plugin/plugin.json:28-31) |

## The public repo

| Rule | What must hold | Held by | Test | Basis |
|---|---|---|---|---|
| SPEC-28 | The feedback block exists only when `KISS_FEEDBACK` is exactly `1`. | `rules/feedback.py` | `feedback.py --selftest` | (inferred: rules/feedback.py:20-22, 42-43) |
| SPEC-29 | A feedback block never holds a project's name, a path of the machine or the project, code, data, a project URL or a secret. | skill text: the rule is printed with the step | `feedback.py --selftest` checks only that the rule is printed | (inferred: rules/feedback.md:25-29, rules/feedback.py:40) |
| SPEC-30 | No secret goes into a memory note or a kiss-mini brief, and a reviewer never prints one. | `check_memory.py` for notes; skill text for the rest | `check_memory.py --selftest` | (inferred: skills/kiss-dream/scripts/check_memory.py:20, 61-62, 76-77, 133-134, skills/kiss-mini/references/handoff.md:47, skills/kiss-harness/templates/reviewer.md:3) |
| SPEC-31 | No commit is pushed to the public KISS repo before the leak scan read it: its message, its file names and its files. The scan refuses when it has no word list, and never says "nothing found" then. | `tools/leak_scan.py`; text says when to run it | `leak_scan.py --selftest` | (inferred: tools/leak_scan.py:1-15, 83-124, docs/operations/release.md:42-47) |

## Open questions for the owner

None. The eight questions of 2026-12-21 are answered by DEC-31 to DEC-35 in the [decision log](docs/decisions.md).
