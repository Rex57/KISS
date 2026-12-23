# How to release KISS

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 6deb737443d7.

For the owner, and for an agent that works for the owner. A step with no mark is the owner's rule: no file of the
repo states it. Each push, tag and release needs the owner's yes. (confirmed: .claude/skills/kiss-check-update/SKILL.md:41-42)

## Before you change anything

1. Work on a short branch from `main`, one commit for each item. Stage each file by its path.
2. Keep the author from the repo's own git config.
3. Keep the full history. Do not squash: one commit per ticket and per fix stays on `main`.

## The version

Change `version` in these four files together:

- `.claude-plugin/plugin.json` (confirmed: .claude-plugin/plugin.json:3)
- `.codex-plugin/plugin.json` (confirmed: .codex-plugin/plugin.json:3)
- `gemini-extension.json` (confirmed: gemini-extension.json:3)
- `.antigravity-plugin/plugin.json` (confirmed: .antigravity-plugin/plugin.json:5)

`python3 -I skills/kiss-harness/scripts/prompt.py --selftest` fails when they differ. The marketplace files have no
version. The owner picks the number:

| Change | Number |
|---|---|
| Fixes, or one small feature | patch |
| A new flow | minor |
| A big new skill, or a change that breaks a user's setup | major |

A hotfix gets the next patch number. A suffix such as `-hotfix` ranks below the plain version, so an updater can skip it.
A change to the README alone needs no version and no tag.

## The checks

Run them on the exact commit that you release:

1. Every test of [run-the-tests.md](run-the-tests.md).
2. **The leak scan:** `python3 -I tools/leak_scan.py`. The repo is public. The script reads the files, the file names and
   the message of each new commit (`origin/main..HEAD`), and the files of HEAD. It must exit 0 and say "nothing found".
   Exit 1 names each commit and place: when an old commit of a run holds a private word, change that line in that commit
   before the push. Exit 2 is no answer: do what the reason says, and run it again. The words (names of companies,
   customers and systems, hosts, addresses, paths of a device, session ids) are in `.kiss/leak-words.txt` of the main
   checkout, one regular expression per line; git ignores that file, and it never goes into the repo.
3. **Test installs,** from `git archive` in a folder outside the repo, so your own settings do not change:
   - Claude Code: set `CLAUDE_CONFIG_DIR` to a scratch folder, then run `claude plugin marketplace add <folder>` and
     `claude plugin install kiss@kiss`.
   - Codex: set `CODEX_HOME` to a scratch folder, then run `codex plugin marketplace add <folder>` and
     `codex plugin add kiss@kiss`. A `CODEX_HOME` inside the repo fails: Codex copies the folder into itself.

   Each one must show the new version.

## The release

1. Merge the branch into `main` and delete it. (confirmed: .claude/skills/kiss-check-update/SKILL.md:39-40)
2. `git push origin main`
3. `git tag -a v<version> -F <tag message>`, then `git push origin v<version>`
4. `gh release create v<version> --verify-tag --latest --title "KISS v<version>" --notes-file <notes>`. An alpha gets
   `--prerelease` in place of `--latest`.
5. Check that `git ls-remote --heads origin` shows only `main`, and that the release page shows the new version.

The notes have these parts, in this order. Leave out a part that is empty, but always say when nothing breaks:

1. **Breaking changes:** what stops or acts differently for a user, each with one line on what to do.
2. **Non-breaking changes:** what is new, what changed and what is fixed, each under its own heading.
3. **Removed:** what is gone, and why. A removal that breaks a user's setup stands under "Breaking changes" too.
4. **Upgrade:** the commands.
5. **Tested:** what was tested and what was not.

A fix of a security hole gets a part of its own, "Security", at the top. The tag message has the first three parts in
short lines, with no Markdown.

## After the release

Users update with `claude plugin marketplace update kiss` and `claude plugin update kiss@kiss`, and start a new
session. Then they run `kiss-doctor setup`, because a new version can call a new tool.
(confirmed: README.md:300-303)

To keep KISS in step with the projects it uses, run the repo's own skill `kiss-check-update`.
(confirmed: .claude/skills/kiss-check-update/SKILL.md:10, 15)
