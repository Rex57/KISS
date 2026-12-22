# Run the tests

> Status: current · Owner: Rex57 · Reviewed: 2026-12-21

Commit: 93cb8387a704.

This page is for a person or an agent who changes KISS. It says how to run each test, what each one covers, and what no test covers. The rules that must hold are in [SPEC.md](../../SPEC.md). The release steps are in [release.md](release.md). The parts of the repo are in [ARCHITECTURE.md](../../ARCHITECTURE.md).

KISS has no CI service. The `.github/` folder holds only an issue template (confirmed: .github/ISSUE_TEMPLATE/kiss-feedback.md:1-3). A person runs every check below by hand. Run each command from the repo root.

## What you need

| Need | For | Mark |
|---|---|---|
| Python 3.9 or later | every script and selftest (the scripts use the standard library only) | (confirmed: skills/kiss-doctor/scripts/doctor.py:361) |
| `claude` CLI | `claude plugin validate .` and `claude plugin test .` | (confirmed: .claude/skills/kiss-check-update/SKILL.md:36-37) |
| TypeScript (`tsc`) and the types that Claude Code writes in `.claude-plugin/types` | the type check of the mod | (confirmed: mods/kiss-mini/tsconfig.json:9), (confirmed: .gitignore:8-9) |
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
| `skills/kiss-docs/scripts/cite.py` | (confirmed: skills/kiss-docs/scripts/cite.py:125) |
| `skills/kiss-doctor/scripts/doctor.py` | (confirmed: skills/kiss-doctor/scripts/doctor.py:1791) |
| `skills/kiss-dream/scripts/check_memory.py` | (confirmed: skills/kiss-dream/scripts/check_memory.py:143) |
| `skills/kiss-dream/scripts/guard.py` | (confirmed: skills/kiss-dream/scripts/guard.py:313) |
| `skills/kiss-harness/scripts/briefs.py` | (confirmed: skills/kiss-harness/scripts/briefs.py:202) |
| `skills/kiss-harness/scripts/callcheck.py` | (confirmed: skills/kiss-harness/scripts/callcheck.py:703) |
| `skills/kiss-harness/scripts/cgcallers.py` | (confirmed: skills/kiss-harness/scripts/cgcallers.py:368) |
| `skills/kiss-harness/scripts/metrics.py` | (confirmed: skills/kiss-harness/scripts/metrics.py:1302) |
| `skills/kiss-harness/scripts/prompt.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:309) |
| `skills/kiss-harness/scripts/proof.py` | (confirmed: skills/kiss-harness/scripts/proof.py:252) |
| `skills/kiss-harness/scripts/tickets.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:407) |
| `skills/kiss-housekeeping/scripts/check_docs.py` | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:365) |
| `skills/kiss-housekeeping/scripts/inventory.py` | (confirmed: skills/kiss-housekeeping/scripts/inventory.py:115) |
| `skills/kiss-housekeeping/scripts/move_docs.py` | (confirmed: skills/kiss-housekeeping/scripts/move_docs.py:217) |
| `rules/feedback.py` | (confirmed: rules/feedback.py:54) |
| `.claude/skills/kiss-check-update/scripts/check_update.py` | (confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:255) |

## All selftests in one loop

```
for f in $(git ls-files 'skills/*/scripts/*.py' 'rules/feedback.py' '.claude/skills/*/scripts/*.py' 'tools/*.py'); do
  python3 -I "$f" --selftest >/dev/null || echo "FAIL $f"
done
```

The loop prints a line only for a failure. It runs 19 selftests: the 17 above and the two of `tools/`: `check_docs.py`, this repo's copy of the docs gate, and `leak_scan.py`, the leak scan. The KISS update skill names the same set: every `--selftest` under `skills/` and its own (confirmed: .claude/skills/kiss-check-update/SKILL.md:36). The slowest is `proof.py`, 24 to 47 seconds, because it pushes to real repos in a scratch folder; `callcheck.py` and `check_docs.py` take about 10 seconds each (inferred: 57 runs on 2026-12-21).

## The mod tests

```
claude plugin test .
```

This runs `mods/kiss-mini/mini.test.tsx`, which imports its test helpers from `claude-code/testing` (confirmed: mods/kiss-mini/mini.test.tsx:1). The tests run the mod against a fake engine: a test has no process to run, so the fake takes the shell text the mod sends (confirmed: mods/kiss-mini/mini.test.tsx:12-13). At this commit: 270 pass, 0 fail, in about 23 seconds (inferred: one run on 2026-12-21).

## Validate the plugin

```
claude plugin validate .
```

It checks the plugin and its manifests and prints "Validation passed". It does not run the safety scan or the policy review of the directory (inferred: the command's own closing note).

## The type check of the mod

```
tsc -p mods/kiss-mini
```

The config sets `strict`, `noUncheckedIndexedAccess` and `noEmit`, and includes the types folder of Claude Code (confirmed: mods/kiss-mini/tsconfig.json:5-6), (confirmed: mods/kiss-mini/tsconfig.json:9). The folder `.claude-plugin/types` and the root `tsconfig.json` appear when Claude Code loads the plugin from a checkout; git ignores them (confirmed: .gitignore:8-9). The command ends with "No errors found" at this commit (inferred: one run with TypeScript 5.9.3). (not confirmed: no file of the repo names this command.)

## The docs gate

```
python3 -I tools/check_docs.py .
```

The gate reports and exits 1 on any failure; warnings (a stale page, a long agent file) do not fail it (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:4), (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:233-238). `tools/check_docs.py` is this repo's own copy of `skills/kiss-housekeeping/scripts/check_docs.py`: only its `CONFIG` differs. When you change the master, copy it again and keep that `CONFIG`. The keys of its `CONFIG` are in [settings.md](../reference/settings.md). Its `--selftest` is in the loop above.

For a page written by `kiss-docs`, also run the citation check. It fails when a cited file or line is not at the commit of the page's `Commit:` line (confirmed: skills/kiss-docs/scripts/cite.py:3-5), (confirmed: skills/kiss-docs/scripts/cite.py:12-14).

```
python3 -I skills/kiss-docs/scripts/cite.py . docs/reference/settings.md
```

## What "all" means before a release

The update skill's test step lists: every `--selftest`, `claude plugin validate .`, `claude plugin test .`, and the leak scan, `python3 -I tools/leak_scan.py` (confirmed: .claude/skills/kiss-check-update/SKILL.md:36-37). Add the type check and the docs gate to that list (inferred: the type check guards the mod, and the housekeeping skill says to add the gate to the suite, skills/kiss-housekeeping/SKILL.md:85). The version in the four manifests and the tag belong to [release.md](release.md).

## What no test covers

| Gap | Mark |
|---|---|
| The skill texts. A model reads them; no script tests what a model does with them. | (inferred: the selftests run scripts only) |
| The mod in a real Claude Code window. The tests use a fake engine. | (confirmed: mods/kiss-mini/mini.test.tsx:12-13) |
| Loading the plugin in Codex, Gemini CLI or Antigravity. | (not confirmed: no test of these agents found) |
| A live GitHub or CI call. Selftests use fixtures and fakes. | (inferred: see the network note above) |
