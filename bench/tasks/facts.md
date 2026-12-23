# KISS: run, test, rules, traps (KISS harness)

The rules for agents are in
`AGENTS.md`, the docs map is `docs/README.md`.

## Run

- Environment: none to set. `gh` and every `claude` run need the network: run them outside the sandbox.
- One test: `python3 -I skills/<skill>/scripts/<name>.py --selftest`; the mod: `claude plugin test <W>` (the plugin
  root; on the mod folder it finds no hooks module and exits 1).
- Tests `codegraph affected` cannot see (it lists none in this repo): the `--selftest` of each changed script, and
  `claude plugin test <W>` for a change under `mods/` and to skills/kiss-mini/references/handoff.md.
- Smoke check (one fast end-to-end test): `python3 -I skills/kiss-harness/scripts/prompt.py --selftest`.
- Check a plugin or mod as Claude Code reads it: `claude plugin validate <folder>`.
- Type-check a mod: `npx -y -p typescript tsc -p <mod folder>` (no global `tsc` on this Mac).
- The full check (the controller runs it once, at the end): every `--selftest` under `skills/`,
  `rules/`, `.claude/skills/` and `tools/`, `claude plugin validate .`, `claude plugin test .`, the docs gate, and the leak scan
  (a `git grep` that the controller runs). Then `claude plugin test` once more, from a `git archive HEAD` extracted to a scratch folder
  whose path holds spaces, a long name and the words "codegraph" and "clone" (a selftest of `prompt.py` failed in a folder named "clean clone", 21 Dec; run the selftests there too) (for example
  `.kiss/scratch/<run>/odd path with a long name for codegraph kiss tests/`): a test that depends on the
  checkout's path fails there (owner, 4 Nov, run 6's look-back; run 5's F4 and run 6's L1 were such tests).
- Full check time: 2 minutes.
- Build steps: none. Claude Code loads a mod's TypeScript as it is.
- One commit per fix, also in one file: stage the chosen hunks with `git diff <file>` split on `\n@@` and `git apply --cached` (there is no `git add -p` here) (run 13 L3).
- A change to a counter in `metrics.py` that matches text is checked on the run's own rows (`R/calls.jsonl`) before its recheck (run 13 L5: F20, 15 of 15 false, seen only there).
- Commit trailer, one line: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (from 3 Nov; earlier commits
  also carry a `Claude-Session:` line). Git author is the repo's local config (Rex57); never change it.
- Merge: `ask`. A push always asks.
- After merge: `ask` (a commit after the owner's "merge" goes through the merge gate again; owner, 6 Nov, run 9 L3).
- Flake check: every `--selftest` under `skills/` and `rules/` x 3 (about 3 minutes).
- Shared test resources: none (each selftest uses its own temp folder; `claude plugin test` runs alone, about 15 s).

## Start the product for a reviewer

- Load the work for one session, never in the owner's own sessions:
  `claude -p --plugin-dir <W>/<plugin folder> --model haiku --output-format stream-json --verbose "<prompt>" < /dev/null`.
  Hooks run there; nothing is drawn.
- What a mod draws: a `claude plugin test` test that mounts the pane or band (`$.ui.mount`) and finds its text.
- The live terminal: `tmux` 3.8 drives `claude --plugin-dir <W>` and reads the screen (`tmux capture-pane -p`).
- Scratch: background sessions a test starts are stopped at the end (`claude agents --json`, `claude stop <id>`).
- A live kiss-mini host for a review: the controller runs it itself (run 16 L2, replaces run 11 L3). Put the plugin in a
  scratch folder (`git archive <head>`), make a detached worktree of THIS repo under `.kiss/worktrees/`, and from it run
  `claude -p --plugin-dir <that copy> --model haiku --allowedTools mcp__kiss__handoff "Call the tool mcp__kiss__handoff ..."`:
  the mod starts the host in the main checkout. A new scratch repo is refused ("Workspace not trusted"). Read the tasks from
  `~/.claude/plugins/store/kiss_inline-*.json`. For a permission question start the host with an ask rule in `--settings`.
  At the end: `claude stop <id>`, remove only your own task entries and `.kiss/mini/<id>/` folders, remove the worktree
  (the example: `.kiss/runs/2026-12-21-run16-feedback/live-check.md`).

## Docs

- Docs gate: `python3 -I tools/check_docs.py .`
  (owner, 21 Dec 2026: yes, now that KISS has a docs/ folder; it replaces the no of 3 Nov.)

## Domain docs

- off (default, two-way door). Lasting decisions live in the KISS memory notes and the README.

## Rules a reviewer checks (rubric C)

- Public repo: no company details, no paths of a device (the leak scan above).
- Skill and agent text states rules only: no company names, no "where the idea came from".
- A skill used only now and then is user-invoked (`disable-model-invocation: true`).
- KISS installs only on the owner's request, from the official sources, after the owner sees each command
  (`kiss-doctor setup`, D14 of 3 Nov); everything else reports and the owner installs.
- Each fact has one home: a script reads a list from its source (the harness skill table, `rules/codegraph.md`).
- A version change touches the four manifests that carry `version`.
- A fix that narrows a matcher (a regex, a filter) keeps the old matcher's true cases as tests: list them from the old code before the change (run 12 L2: F3's narrower WARN lost three orders, F8).
- A `Skipped:` or `Risk:` line that states a fact about code cites its `file:line` (run 12 L3: a line said `cgcallers.run` had a timeout; `cgcallers.py:330-336` has none).
- A test makes a read or a write fail with a folder or bad bytes, never with file modes (root ignores them; run 9 L1).
- A rule added to a skill step is read against every step, template and script that names the same thing (a file, a
  line form, a message); a clash is a finding (run 9 L2).
- A change that reads more of the owner's files tests a fixture with the owner's own text in those files (run 10 L1).
- In `callcheck.py`'s generic pattern, a false 0 is a fix, and a false name is a log (run 10 L3).
- A read that fails (a git call, a file) is "unknown", never an empty text, 0 or "clean", and each reader of that value
  names its answer for unknown (run 16 L1: the same fault four times, a commit count read as 0 and a file read as empty).
- A test's fake output of a tool (git, CodeGraph, claude) is copied from a real run of that tool, and the test names
  the real command; a fake that answers what the tool never prints is a finding (run 11 L1: the first F3 fix passed a
  fake `git worktree list` line).

## Mods (Claude Code)

- The authority for the API is the running build's types: `<W>/.claude-plugin/types/claude-code/index.d.ts`
  (17k lines: grep it), which a `--plugin-dir <W>` session writes when it loads the mod (`claude plugin test` does not,
  2.1.318); its first line names the build that wrote it. Without one in W, use the main checkout's copy, read only: write a tsconfig under `.kiss/scratch/<run>/` that extends W's `mods/kiss-mini/tsconfig.json` and points at the main checkout's `.claude-plugin/types`, then `npx -y -p typescript tsc -p <that folder>` (run 12 L1, replaces "Without one in W, use the main checkout's copy, read only."; run 12's `tsc-head/` is the example). The `plugin-authoring` skill holds `reference.md` and
  `examples/`: read them; do not run that skill's "write the mod under dev-mods" step.
- The working mod is `mods/kiss-mini/` (its 2 Nov spike folder is gone). The spike's findings: a spawned worker's report reaches the session that spawned it as a peer message (and can start a
  turn there); `tool.call`, `turn.complete` and `session.append` carry the worker's `agentId`; `$.session.send`
  needs the FULL session id and is refused for a session that is not running; a `--bg` session loads a
  `--plugin-dir` mod and reloads it on save.
- A mod's file is listed only in `.claude-plugin/plugin.json` `hooks` (ponytail does it with
  `"hooks": ["./hooks/claude-band.json"]`, a file holding `{ "hooks": {}, "modules": [...] }`), never as
  `hooks/hooks.json`, so Codex, Gemini CLI and Antigravity do not load it.
- Engine facts, measured on 2.1.353 (run 16 L3, `.kiss/runs/2026-12-21-run16-feedback/decisions.md` F-a to F-d): the agent
  status `waiting` is background work the agent owns, never a permission question; a permission question keeps the status
  `running` and fires `classic.PermissionRequest` with `agent_id`, `tool_name` and `tool_input`; a turn that ends while
  background work runs fires `turn.complete` with no report, and the report comes in a later turn; a `$.process.run` with
  no `cwd` throws once the session's own folder is deleted.
- A `--plugin-dir <W>` plugin named `kiss` wins over the installed `kiss@kiss` for that session.

## Traps

- Headless runs on this Mac: the RTK hook rewrites `git ...` to `rtk git ...`, so `--allowedTools "Bash(git:*)"` never
  matches; allow `Bash(rtk:*)` too. `git -c user.name=...` needs approval in a headless run: set the fixture's
  user with `git config` before the run instead.
- A fixture repo that commits after `codegraph init` (`git add -A`) tracks `.codegraph/.gitignore` and hides
  `?? .codegraph/`: read `git status` before the first commit of a fixture whose status matters (run 11 L2).
- A headless test of what an agent file does (CLAUDE.md, AGENTS.md) runs from a fixture under `<repo>/.kiss/scratch/`, never a session scratch folder: in a folder Claude Code does not trust, `claude -p` loads no project CLAUDE.md or AGENTS.md (run 13 L2, live test 4 Dec).
- Code that opens a path from a command or a transcript opens only a regular file (`os.path.isfile`): a FIFO or `/dev/stdin` blocks the read (run 13 L4, F14).
- Fixture repos for tests go under the run's scratch folder.
- A file written under `~/.claude/dev-mods/` starts the "turn on mods" question in the owner's session: test mods
  with `--plugin-dir` from a scratch folder instead.
- The mods API is early access: the running build's `claude-code.d.ts` is the authority, not memory or old docs.
- `claude plugin list` does not list a `--plugin-dir` plugin, so `kiss-doctor` reports it missing in such a test.
- A `claude --bg` host started from a folder Claude Code has not trusted answers "Workspace not trusted"; accepting
  would change the owner's `~/.claude.json`. Start the host from W, and run the senders from the scratch repo.
- Loading `--plugin-dir <W>` lays `.claude-plugin/types/` and a root `tsconfig.json` in W: both must be ignored.
- **Every headless test leaves a session folder in the owner's real `~/.claude/projects/`** (one per new working
  folder, named after its path). Before the first headless run, save `ls ~/.claude/projects`;
  after the last one, move each folder your runs made (and only those) to the Trash with `/usr/bin/trash <path>`
  (outside the sandbox), and check that the listing equals the saved one. A report states both listings.
- **kiss-dream (memory) tests touch the owner's real `~/.claude` and agentmemory.** The skill finds a repo's memory
  as `~/.claude/projects/*<repo>*/`: a fixture repo gets a unique name that matches no other project folder (never
  "KISS"), and a test changes only that fixture's project folder. Prefer a scratch `CLAUDE_CONFIG_DIR` when a
  headless run is logged in there. Every test prompt says "agentmemory is out of scope: skip step 4", and, when
  agentmemory answers, the test checks that `GET /agentmemory/memories` has the same count before and after. agentmemory
  is an optional add-on (owner, 3 Nov): its being down never stops a test or a skill run. List `~/.claude/projects/` before
  and after each test: only the fixture's folder may differ. Remove the fixture's folder at the end.
- Never write or remove a `.consolidate-lock` outside a fixture's own memory folder (Claude Code's auto-dream lock).
- **In `claude plugin test`, a `process.run` handler that throws reaches the mod as "HooksError: no implementation for process.run"**, not the thrown text: a test cannot show a timeout's words; it fakes a failure with an exit code and output copied from the real tool instead (run 15, fix round 2).
- **A spawned worker's Bash starts in the host session's folder**, whatever `cwd` `$.agent.spawn` sets (2.1.318, run 8
  F1): a guard or a test that assumes the worker's shell is in its worktree is wrong; the kiss-mini mod puts a `cd` first.
- **A hook that rewrites a Bash command after auto mode reviewed it gets the command refused once** (fixed in Claude Code 2.1.353; older builds still do it) ("a hook changed
  this call's input"): a mod that must change a command tells the agent the exact form to send instead (run 8 N1).
- **Every `--plugin-dir` kiss host shares one inline store file** under `~/.claude/plugins/store/` (`kiss_inline-*`):
  a test removes only its own task entries from it, never the file, when an owner's `--plugin-dir` session may use it.
- **A reviewer's limit on `~/.claude` names what stays allowed:** a headless session's folder and the `kiss_inline`
  store file (run 10 L2: a reviewer skipped the real host for this reason).
- **A test that installs software runs in an Apple `container`** (run it outside the sandbox; `container system
  start` first): a Linux image such as node:22-bookworm-slim, a read-only `git archive` of W, nothing from the owner's
  home, `--rm`. Never on the owner's own device.
- **A run's worktree lives in `<repo>/.kiss/worktrees/<run>/`** (git-ignored), not in a session scratch folder: a
  session restart deleted one on 4 Nov (owner, G1).
- **Never `git stash` in a run:** the stash stack is shared by the main checkout and every worktree. Set work aside
  with a work-in-progress commit on the run's branch instead (owner, 4 Nov).
- **Never touch the owner's keychain.** A test never sets `HOME`
  (not in the shell, not through `--settings` env), never logs in a scratch config, and never runs `security`,
  `claude login`, `/login` or `codex login`. A scratch `CLAUDE_CONFIG_DIR` or `CODEX_HOME` may be used only for
  commands that need no login (`claude plugin ...`, `codex plugin ...`, file checks); a check that needs a logged-in
  session is "cannot check". When a keychain prompt appears, stop the test.
- **The feedback switch in a test:** the owner may set `KISS_FEEDBACK` in `~/.claude/settings.json` "env", which
  Claude Code applies itself, so `env -u` in the shell does not turn it off. Set the mode of each headless test with
  `--settings '{"env":{"KISS_FEEDBACK":"1"}}'` (on) or `"0"` (off). A kiss-dream test moves notes into a scratch
  folder, never the real `~/.Trash`.
- **kiss-doctor's feedback switch writes Claude Code's user settings.** Its tests use scratch copies of a settings
  file or a scratch `CLAUDE_CONFIG_DIR`; the owner's `~/.claude/settings.json` is never written. Claude Code itself
  rewrites that file (plugin and marketplace state at a session start), so a hash alone
  cannot tell who wrote it: save a copy in scratch before the run, and at the end check that no
  `settings.json.kiss-backup-*` file exists and `env.KISS_FEEDBACK` is unchanged, with a diff against the copy.
