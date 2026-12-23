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
(`claude`, `codex`, `gemini` or `antigravity`), and report the lines it prints. What it tells the owner to add, the owner
adds: you edit no shell profile and no `config.toml` of Codex. Then end the run; the block comes only when the mode was
on when this run began.

**Setup.** When the owner asks `kiss-doctor setup`:

- S1. **Plan.** Run only `python3 -I "$KD/scripts/doctor.py" setup <agents>`, with the agents the owner names
  (`setup claude`), or, when the owner names none, your own agent's name, and say that `kiss-doctor setup <others>`
  covers the rest. When the script says that your agent is not on PATH, offer setup for the agents it lists.
- S2. **Show and ask.** Show the plan as printed, with each item's changes line (a rule section that is moved or replaced
  loses the owner's own lines in it; the backup keeps them). Ask "all, none, or the numbers?", and wait. The owner's
  answer is the go.
- S3. **Apply.** Run only the call the plan's last line names, `python3 -I "$KD/scripts/doctor.py" setup [<agents>]
  --apply <answer> --plan <id>`, with `all`, `none` or the owner's numbers (`1,3`) as the answer and the plan id the
  plan printed. Never type an install command yourself; every command comes from the script's install table. When the
  script refuses (the plan changed, or the answer is not in it), show its line and go back to S2 with the plan as it is
  now. Each command stops after 5 minutes as a FAIL, so the call can need 5 minutes for each command it runs: give it
  that timeout, or run it in the background and wait for it to end.
- S4. **Report** what it printed: each item done, a FAIL with its output and the items not run, the checks again, and
  the steps by hand.

**The checks.** For every other call:

1. **Run the checks:** `python3 -I "$KD/scripts/doctor.py"`. It checks each agent whose CLI is on PATH; name
   agents to check fewer (`claude`, `codex`, `gemini`, `antigravity`).
2. **Compare with your own skill list.** The script reads the disk; your skill list is what this session loaded.
   A skill on disk but not in your list needs a reload (`/reload-plugins` in Claude Code, a new session elsewhere),
   unless its line says `user-only`. The script cannot see Antigravity's plugin folders, so there your list decides. A
   KISS skill in your list that the script calls "not installed" (a session loaded from a plugin folder, or a KISS repo
   newer than the install) is INFO with that reason, never FAIL.
3. **Report** every INFO line with its reason (the feedback mode is one), and every WARN and FAIL line with its fix: the
   line's own words, and the README section in its `[fix: ...]` (`$KD/../../README.md`). End the report with one line per
   agent checked: "Ready for a KISS run on <agent>" when that agent has no FAIL line, else that agent's FAIL lines to fix
   first; then name `kiss-doctor <agent>` to check only the agents in use.
4. **Fix on the owner's yes.** Tools, skills and the CodeGraph rule go in through **Setup**, only the items the owner
   says yes to, or by the owner from the README links; never append or replace the rule by hand. With a yes, your one
   file fix is to delete a `CODEGRAPH_START` block (read the file first); then run step 1 again.
!`python3 -I "${CLAUDE_PLUGIN_ROOT}/rules/feedback.py" 5 kiss-doctor`

(Agents other than Claude Code: at the end of the run, run `python3 -I <the KISS plugin folder>/rules/feedback.py 5 kiss-doctor` and follow what it prints.)
