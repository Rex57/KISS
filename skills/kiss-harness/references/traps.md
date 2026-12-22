# Traps

The traps that cost a run time in any project. The controller, the implementer and the reviewer read this file once.
A project's own traps are in its facts file (`.kiss/project.md`).

- Use absolute paths in every command: a shell that resets its folder has built in the main checkout before.
- A `cd` inside a command can move the session's folder for every later command: use `git -C` and absolute paths. (The
  close leaves W with one on purpose.)
- zsh: write heredocs as `<<'EOF'` (an unquoted one runs every backtick); zsh does not split an unquoted `$VAR`
  into words; macOS has no `timeout`.
- A test that reads the clock twice flakes at a second boundary: read it once per stamp.
- A ticket with a time window (freshness, a timeout, staleness) needs a test that runs the clock past that window:
  a test inside the window passes while the feature fails later.
- A test that reads what a fake server recorded waits for that record, not only for the client's answer.
- A worktree has no CodeGraph watcher: `codegraph sync -q "W"` after each commit.
- A seed or a sync can run for minutes: give it a 10-minute timeout (Claude Code: the Bash tool's
  `timeout: 600000`), or a short default timeout kills it and the agent runs it again.
- A background command that detaches its own work (`( ... ) &`, `nohup`, `setsid`) reports done at once: put the
  work itself in the background call, never a detached subshell inside it.
- A wait for a line that another program writes to a log needs an end: `end=$((SECONDS+600)); until grep -q 'PATTERN'
  "LOG" || [ $SECONDS -ge $end ]; do sleep 10; done`, then read the log. Never `tail -F | grep -m1`: on a quiet log it
  never stops.
- A script's wait is bounded by the clock, not by a number of tries: each try can have its own long timeout.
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
- A tool result that shows a preview and names a file: read the file before you act.
- A GUI app: before a click or a key, refuse while another copy of the product runs (the owner's own app gets the
  click), and check which app is in front through a second source (its process id or window title), not the
  screenshot alone.
- Code Mode: a loop left running stops when its script returns. Put a long check in one shell command with a short
  timeout, so it moves to the background.
