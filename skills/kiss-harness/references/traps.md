# Traps

The traps that cost a run time in any project. The controller and the reviewer read this file once.
A project's own traps are in its facts file (`.kiss/project.md`).

- A shell can reset its folder, and a `cd` inside a command can move the session's folder for every later command: use
  `git -C` and absolute paths, or a build lands in the main checkout. (The close leaves W with one `cd` on purpose.)
- zsh: write heredocs as `<<'EOF'` (an unquoted one runs every backtick); zsh does not split an unquoted `$VAR`
  into words; macOS has no `timeout`.
- A `codegraph sync` can run for minutes: give it a 10-minute timeout (Claude Code: the Bash tool's `timeout: 600000`), or
  a short default timeout kills it.
- A background command that detaches its own work (`( ... ) &`, `nohup`, `setsid`) reports done at once: put the
  work itself in the background call, never a detached subshell inside it.
- A wait ends by the clock, not by a number of tries: each try can have its own long timeout. Never wait with `tail -F |
  grep -m1`: on a quiet log it never stops.
- A full test on CI in parallel parts: a pass needs every part, for the full sha. One part is "everything else" by
  exclusion, so a new test is never lost. Compare the test names of the split run once with an unsplit run before you
  trust it.
- A CI workflow for test branches: its trigger is a push to those branches only, with read-only permissions, no secrets,
  and each action pinned to a sha.
- A check or a mutant of a test script runs with a fake container program first on its `PATH`: a real one can stop
  another agent's test.
- A script that runs on a server: run it on that real system in CI, not only with stubs, because file modes, access lists
  and services differ.
- A login step for the owner: give the whole command, ready to copy, with the address and the user name, and say which
  password it asks for.
- A GUI app: before a click or a key, refuse while another copy of the product runs (the owner's own app gets the
  click), and check which app is in front through a second source (its process id or window title), not the
  screenshot alone.
- Code Mode: a loop left running stops when its script returns. Put a long check in one shell command with a short
  timeout, so it moves to the background.
