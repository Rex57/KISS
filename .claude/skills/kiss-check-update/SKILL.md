---
name: kiss-check-update
description: Check each upstream source KISS calls or copies (Matt Pocock's skills, ponytail, CodeGraph, the mods API) against its latest version, then port, test and update the record. KISS repo only.
disable-model-invocation: true
allowed-tools: Bash(python3 -I "${CLAUDE_SKILL_DIR}/../../../rules/feedback.py" *)
---

# KISS check update

You keep KISS in step with its upstream sources; the owner decides what to port and when to release. `CU` is this
skill's folder (the folder of this file); the record is `$CU/upstream.json` (upstream repos, tags, paths and
fingerprints only, never a path of this device). Run every command from the KISS repo root, with the network
(`gh`, `npm`).

1. **Run the check:** `python3 -I "$CU/scripts/check_update.py"` prints one line per source: `same`, or one line per
   finding. Exit 1 on any change; exit 2 when `gh`, `npm` or `claude` fails (nothing was compared: fix the login or
   the network and run it again).
   Then look past each GitHub source's latest release: `gh api repos/<repo>/compare/<latest tag>...HEAD --jq
   '.total_commits, (.commits[].commit.message | split("\n")[0])'`. Name each big change that is not released yet (a new or
   removed skill, a changed flow) in one line; port it only after its release. When the owner asks about the installed
   copies, compare each `version` in `claude plugin list --json` with its source's latest release, and give for each older one
   the command `claude plugin update <plugin>@<marketplace>`: the owner runs it.
   All `same`: stop here and say so.
2. **Read each diff** behind its compare link: what changed in the files the record names. For a new Claude Code build,
   read its CHANGELOG sections
   (`gh api -H 'Accept: application/vnd.github.raw' repos/anthropics/claude-code/contents/CHANGELOG.md`) for lines on
   mods, plugins, skills and hooks. For each finding, write one line: what changed, which KISS file it touches, and
   whether to port it.
3. **Port what fits**, on a branch, in the KISS files the record names. A large change (a new flow, many files) becomes
   a harness run instead (`kiss-harness`, the finding as its request). A called skill that turned user-only leaves
   KISS's skill table, or KISS keeps its own copy of the rule. Done when each finding is ported, handed to a harness
   run, or set aside by the owner.
4. **Run the tests:** `python3 -I tools/run_tests.py`. Done when all pass.
5. **Update the record** for the sources you ported or read with nothing to port, only those:
   `python3 -I "$CU/scripts/check_update.py" --update <source name>...`. It refuses when a recorded file is gone at the
   new tag: for a moved or removed file, first change its `path` (or delete its entry) in `$CU/upstream.json`. Commit
   the port and the record by explicit path, then run the leak scan `python3 -I tools/leak_scan.py` (it reads commits).
   Done when step 1 shows `same` for those sources and the leak scan passes.
6. **Merge on the owner's go:** `git switch main`, `git merge --ff-only <branch>`, `git branch -d <branch>`; only main
   stays. Done when main holds the port and the branch is gone, or the owner has said not now.
7. **Release on the owner's go**, by the steps of [release.md](../../../docs/operations/release.md): a tag, a push and
   a GitHub release only when the owner says so. Done when the owner has the release or has said not now.
!`python3 -I "${CLAUDE_SKILL_DIR}/../../../rules/feedback.py" 8 kiss-check-update`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS repo>/rules/feedback.py 8 kiss-check-update` and follow what it prints.)
