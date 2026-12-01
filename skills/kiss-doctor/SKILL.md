---
name: kiss-doctor
description: Check this device's KISS setup (the CodeGraph rule, the skills and the tools KISS calls); with `setup`, plan the install of what is missing.
disable-model-invocation: true
allowed-tools: Bash(python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" *)
---

# KISS doctor

You check the setup and report it. KISS installs only on the owner's request, from the official sources, after the
owner sees each command. `KD` is this skill's folder (the folder of this file).

**Feedback on or off.** When the owner asks `kiss-doctor feedback on` (or `feedback off`), run only
`python3 -I "$KD/scripts/doctor.py" feedback on <agent>` (or `off <agent>`), with your own agent's name as `<agent>`
(`claude`, `codex`, `gemini` or `antigravity`), and report the lines it prints: what changed or what the owner must add,
and that a new session is needed. Then end the run; the block comes only when the mode was on when this run began. Only
`claude` writes a file: `env.KISS_FEEDBACK` in Claude Code's user settings (`"1"` or `"0"`), after a backup. No form edits
a shell profile or Codex's `config.toml`.

**Setup.** When the owner asks `kiss-doctor setup`:

- S1. **Run** only `python3 -I "$KD/scripts/doctor.py" setup <agents>`, with the agents the owner names (`setup claude`),
  or, when the owner names none, your own agent's name (`claude`, `codex`, `gemini` or `antigravity`), and say that
  `kiss-doctor setup <others>` covers the rest. The plan and the checks cover only those. It finds the OS, the shell and
  the package manager, runs the checks, and prints a numbered plan of what is missing: each item with its command, its
  source and what it changes; then the steps by hand, which setup never runs (a `sudo` command, Antigravity's copy
  steps, Codex's `/hooks` trust, a new session and its login); then the optional links. Optional items: `pyright`
  and `typescript-language-server` (only for a language the repo has files of) and CodeGraph's MCP server for each
  agent (through the agent's own `mcp add`; Claude Code also gets the permission `mcp__codegraph__*`; Antigravity: a
  step by hand). When the script says that your agent is not on PATH, show that line and offer
  `kiss-doctor setup <the agents it lists>`.
- S2. **Show and ask.** Show the plan as printed, ask "all, none, or the numbers?", and wait. The owner's answer is
  the go.
- S3. **Apply.** Run only the call the plan's last line names, `python3 -I "$KD/scripts/doctor.py" setup [<agents>]
  --apply <answer> --plan <id>`, with `all`, `none` or the owner's numbers (`1,3`) as the answer and the plan id the
  plan printed. Never type an install command yourself; every command comes from the script's install table. A plan
  that changed since the owner saw it is refused: show it again (S2). An answer the script refuses: show its line and
  ask again. The script runs the items one at a time, stops at the first failure, runs the checks again (it leaves
  out an agent whose items the owner picked none of, and names it in one line), and prints the steps by hand. Each
  command stops after 5 minutes as a FAIL, so the call needs up to 5 minutes per command it runs: for one or two
  items give it a 10-minute timeout (Claude Code: the Bash tool's `timeout: 600000`); for more, run it in the
  background (Claude Code: `run_in_background`) and wait for it to end.
- S4. **Report** what it printed: each item done, a FAIL with its output and the items not run, the checks again
  with the line of the agents left out, and the steps by hand.

1. **Run the checks:** `python3 -I "$KD/scripts/doctor.py"`. It checks each agent whose CLI is on PATH; name
   agents to check fewer (`claude`, `codex`, `gemini`, `antigravity`). Per agent: the CodeGraph rule (KISS's
   `rules/codegraph.md`, found by its bold lead-ins) in the global instructions file; for Claude Code also in
   `rules/**/*.md` under its config folder, with `@` imports followed for 4 hops, where a file holds it only with more
   than half of its bold lead-ins, and each such file must equal the rule. A copy with every lead-in but other
   words is a WARN. Then each skill in
   the skill table of each KISS skill that has one and KISS's own (installed, enabled, once, callable by the model), and the tools: a WARN when
   CodeGraph is older than 1.6.4 or when this repo's index needs a rebuild (`codegraph index "<repo>"`).
   Done when it prints its summary line.
2. **Compare with your own skill list.** The script reads the disk; your skill list is what this session loaded.
   A skill on disk but not in your list needs a reload: `/reload-plugins` in Claude Code, a new session elsewhere.
   A line marked `user-only: never in the model's list` is a skill only the owner starts: it is never in your
   list, so report no reload for it.
   The script cannot see Antigravity's plugin folders, so there your list decides. A KISS skill in your list that
   the script calls "not installed" (a session loaded from a plugin folder, or a KISS repo newer than the install)
   is INFO with that reason, never FAIL; in Claude Code the script prints it as INFO itself.
3. **Report** the feedback mode line (on or off, and where it is set), every INFO line with its reason, and every WARN and FAIL line with its fix, taken from the README section in its `[fix: ...]`
   (`$KD/../../README.md`). End the report with one line per agent checked: "Ready for a KISS run on <agent>" when that agent
   has no FAIL line, else that agent's FAIL lines to fix first; then name `kiss-doctor <agent>` to check only the agents
   in use. Done when each WARN and FAIL line has its fix.
4. **Fix on the owner's yes.** The owner installs tools, skills and the CodeGraph rule with `kiss-doctor setup`
   (or the README links); never append or replace the rule by hand. On Claude Code a missing rule gets the item that writes
   a copy to `rules/kiss.md` under the config folder, and a section in `CLAUDE.md` that is older or edited gets the item
   "move the CodeGraph section of <file> to <copy>". A WARN copy of the rule elsewhere (it differs from KISS's text, or is
   an older or edited copy) gets the setup item "replace the CodeGraph section of <file>". Show the item with its
   changes line (the owner's own lines in that section are lost and kept in the backup), say to start a new session after it, and on the owner's yes
   run only that item, with the plan's call `setup [<agents>] --apply <its number> --plan <id>`. With a yes, your
   one file fix is to delete a `CODEGRAPH_START` block (read the file first). Then run step 1 again.
!`python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" 5 kiss-doctor`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS plugin folder>/rules/feedback.py 5 kiss-doctor` and follow what it prints.)
