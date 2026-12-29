# Run the tests

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 6543a6bfa384.

This page is for a person or an agent who changes KISS. It says how to run each test, what each one covers, and what no test covers. The rules that must hold are in [SPEC.md](../../SPEC.md). The release steps are in [release.md](release.md). The parts of the repo are in [ARCHITECTURE.md](../../ARCHITECTURE.md).

KISS has no CI service. The `.github/` folder holds only an issue template (confirmed: .github/ISSUE_TEMPLATE/kiss-feedback.md:1-3). A person runs every check below by hand. Run each command from the repo root.

## What you need

| Need | For | Mark |
|---|---|---|
| Python 3.9 or later | every script and selftest (the scripts use the standard library only) | (confirmed: skills/kiss-doctor/scripts/doctor.py:372) |
| `claude` CLI | `claude plugin validate .` and `claude plugin test .` | (confirmed: tools/run_tests.py:34-35) |
| TypeScript (`tsc`) and the types that Claude Code writes in `.claude-plugin/types` | the type check of the mod | (confirmed: mods/kiss-mini/tsconfig.json:9), (confirmed: .gitignore:11-12) |
| `git` | the docs gate and several selftests, which build scratch repos | (inferred: the selftests of check_docs.py and proof.py run git in scratch folders) |

No selftest needs the network. The one script that reads GitHub, `check_update.py`, tests its logic on fixture data (inferred: skills and rules scripts hold no network call, and `.claude/skills/kiss-check-update/scripts/check_update.py` line 195 builds its link from a fixture). Use `python3 -I` so no folder of the script lands on the import path (confirmed: rules/feedback.py:16).

## One command

```
python3 -I tools/run_tests.py
```

It runs every script's `--selftest`, the mod tests, the plugin check and the docs gate at the same time, in about 25 seconds. A failed test prints a `FAIL` line and its last lines, and the exit code is 1. A test that runs past 10 minutes is ended. With files as arguments, it runs only the tests of those files, and it names each file that no test covers:

```
python3 -I tools/run_tests.py skills/kiss-harness/scripts/tickets.py docs/README.md
```

It does not run the leak scan or the type check, and it never starts itself: `python3 -I tools/run_tests.py --selftest` tests it.

## One script

Each script has a `--selftest`. It plants its faults in a scratch folder, checks that the code catches each one, and prints `<name> selftest ok` (inferred: the last line of each of the 17 selftests at this commit). The exit code is 0 on a pass.

```
python3 -I skills/kiss-harness/scripts/tickets.py --selftest
```

The 17 scripts that take `--selftest`:

| Script | Mark |
|---|---|
| `skills/kiss-code-clean/scripts/rank.py` | (confirmed: skills/kiss-code-clean/scripts/rank.py:67) |
| `skills/kiss-docs/scripts/cite.py` | (confirmed: skills/kiss-docs/scripts/cite.py:246) |
| `skills/kiss-doctor/scripts/doctor.py` | (confirmed: skills/kiss-doctor/scripts/doctor.py:1854) |
| `skills/kiss-dream/scripts/check_memory.py` | (confirmed: skills/kiss-dream/scripts/check_memory.py:143) |
| `skills/kiss-dream/scripts/guard.py` | (confirmed: skills/kiss-dream/scripts/guard.py:313) |
| `skills/kiss-harness/scripts/callcheck.py` | (confirmed: skills/kiss-harness/scripts/callcheck.py:738) |
| `skills/kiss-harness/scripts/cgcallers.py` | (confirmed: skills/kiss-harness/scripts/cgcallers.py:394) |
| `skills/kiss-harness/scripts/heavy.py` | (confirmed: skills/kiss-harness/scripts/heavy.py:564) |
| `skills/kiss-harness/scripts/metrics.py` | (confirmed: skills/kiss-harness/scripts/metrics.py:1394) |
| `skills/kiss-harness/scripts/prompt.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:472) |
| `skills/kiss-harness/scripts/proof.py` | (confirmed: skills/kiss-harness/scripts/proof.py:263) |
| `skills/kiss-harness/scripts/tickets.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:890) |
| `skills/kiss-housekeeping/scripts/check_docs.py` | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:365) |
| `skills/kiss-housekeeping/scripts/inventory.py` | (confirmed: skills/kiss-housekeeping/scripts/inventory.py:115) |
| `skills/kiss-housekeeping/scripts/move_docs.py` | (confirmed: skills/kiss-housekeeping/scripts/move_docs.py:217) |
| `rules/feedback.py` | (confirmed: rules/feedback.py:57) |
| `.claude/skills/kiss-check-update/scripts/check_update.py` | (confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:255) |

The one command also runs the selftests of `bench/bench.py`, `tools/check_docs.py` and `tools/leak_scan.py`: 20 selftests, and with the mod tests, the plugin check and the docs gate 23 tests (inferred: one run on 2026-12-23, 23 seconds). It finds them by the globs of its `SCRIPTS` line (confirmed: tools/run_tests.py:12), so a new script with a `--selftest` in one of these folders needs no other change. `proof.py --selftest` runs its parts at the same time, and `--selftest <part>` runs one of them (confirmed: skills/kiss-harness/scripts/proof.py:263-264, 356-367).

## The mod tests

```
claude plugin test .
```

This runs the four `*.test.tsx` files of `mods/kiss-mini/`. They share the helpers of `world.tsx`, which come from `claude-code/testing` (confirmed: mods/kiss-mini/world.tsx:1-2). Import `test` from `world.tsx`: it gives each test 60 seconds, not the kit's 5, because the one command runs all tests at the same time (confirmed: mods/kiss-mini/world.tsx:5-6). The tests run the mod against a fake engine: a test has no process to run, so the fake takes the shell text the mod sends (confirmed: mods/kiss-mini/world.tsx:19-20). At this commit: 294 pass, 0 fail, in about 7 seconds when it runs alone (inferred: one run on 2026-12-23).

## Validate the plugin

```
claude plugin validate .
agy plugin validate .
```

`claude plugin validate .` checks the Claude Code plugin and its manifests and prints "Validation passed". It does not run the safety scan or the policy review of the directory (inferred: the command's own closing note). `agy plugin validate .` validates `.antigravity-plugin/plugin.json` and Antigravity's bundled components when the Antigravity CLI (`agy`) is installed.

## The type check of the mod

```
tsc -p mods/kiss-mini
```

The config sets `strict`, `noUncheckedIndexedAccess` and `noEmit`, and includes the types folder of Claude Code (confirmed: mods/kiss-mini/tsconfig.json:5-6), (confirmed: mods/kiss-mini/tsconfig.json:9). The folder `.claude-plugin/types` and the root `tsconfig.json` appear when Claude Code loads the plugin from a checkout; git ignores them (confirmed: .gitignore:11-12). The command prints nothing and exits 0 at this commit (inferred: one run with TypeScript 5.9.3). (not confirmed: no file of the repo names this command.)

## The docs gate

```
python3 -I tools/check_docs.py .
```

The gate reports and exits 1 on any failure; warnings (a stale page, a long agent file) do not fail it (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:4), (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:233-238). `tools/check_docs.py` is this repo's own copy of `skills/kiss-housekeeping/scripts/check_docs.py`: only its `CONFIG` differs. When you change the master, copy it again and keep that `CONFIG`. The keys of its `CONFIG` are in [settings.md](../reference/settings.md). The one command above runs its `--selftest`.

For a page written by `kiss-docs`, also run the citation check. It fails when a cited file or line is not at the commit of the page's `Commit:` line (confirmed: skills/kiss-docs/scripts/cite.py:3-6), (confirmed: skills/kiss-docs/scripts/cite.py:14-16).

```
python3 -I skills/kiss-docs/scripts/cite.py . docs/reference/settings.md
```

## What "all" means before a release

The update skill's test step runs the one command, `python3 -I tools/run_tests.py`
(confirmed: .claude/skills/kiss-check-update/SKILL.md:33). That is every `--selftest`, `claude plugin validate .`,
`claude plugin test .` and the docs gate (confirmed: tools/run_tests.py:34-39). Its next step runs the leak scan,
`python3 -I tools/leak_scan.py`, after the commit (confirmed: .claude/skills/kiss-check-update/SKILL.md:36-38).
Add the type check (inferred: it guards the mod, and tools/run_tests.py:34-39 does not run it). The version in the four
manifests and the tag belong to [release.md](release.md).

## What no test covers

| Gap | Mark |
|---|---|
| The skill texts. A model reads them; no script tests what a model does with them. | (inferred: the selftests run scripts only) |
| The mod in a real Claude Code window. The tests use a fake engine. | (confirmed: mods/kiss-mini/world.tsx:19-20) |
| Loading the plugin in Codex, Gemini CLI or Antigravity. | (not confirmed: no test of these agents found) |
| A live GitHub or CI call. Selftests use fixtures and fakes. | (inferred: see the network note above) |
