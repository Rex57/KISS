# KISS: rules for an agent that changes this repo

KISS is a plugin for Claude Code, Codex, Gemini CLI and Antigravity: skills as text, scripts in Python, and one Claude
Code mod in TypeScript. The map of all docs is [docs/README.md](docs/README.md); the code map is
[ARCHITECTURE.md](ARCHITECTURE.md).

## Commands

Run them from the repo root. There is no build step and no CI: these commands are the whole test suite.

```bash
python3 -I tools/run_tests.py [FILE...]                  # all tests at once, or only those of the changed files
python3 -I tools/run_tests.py --selftest                 # its own test, which it never starts itself
python3 -I skills/<skill>/scripts/<name>.py --selftest   # one script's test
claude plugin test .                                     # the mod's tests (in mods/kiss-mini it finds nothing)
claude plugin validate .                                 # the manifests and the skill files
python3 -I tools/check_docs.py .                         # the docs gate
python3 -I tools/leak_scan.py                            # the leak scan of the new commits, before each push
```

All tests in one loop, the type check and what each test covers:
[docs/operations/run-the-tests.md](docs/operations/run-the-tests.md).

## Rules

- **The repo is public.** Write general words: no company, customer or system names, no device paths, no session ids,
  in files and in commit messages.
- **A skill text states rules only.** Leave out where an idea came from and who else does it.
- **A fact has one home.** Scripts read lists from their source: `doctor.py` reads each skill's "Skills it uses" table
  and names README sections as fixes, so a renamed README heading needs a change there too.
- **A guard that code can decide, and whose failure loses data or publishes work, is code with a test:** a script with a
  selftest, or the `kiss-mini` mod. The other safety rules are text that the agent follows.
- **A read that fails is "unknown",** never empty, 0 or clean. Each reader of the value says what it does with unknown.
- **Scripts use the standard library only** and run on Python 3.9.
- **A skill that people use now and then is user-only** (`disable-model-invocation: true`), so it costs no context.
- **A fake tool answer in a test is copied from a real run** of that tool, and the test names the command.
- **A narrower matcher keeps its old true cases** as tests.
- **Tests stay in scratch folders.** Use a scratch `CLAUDE_CONFIG_DIR` or `CODEX_HOME` for commands that need no login.
  Leave `HOME`, the keychain, any login and the user's real settings alone.
- **One commit for each item,** each file staged by its path. Set work aside with a commit on your branch: the stash is
  shared by all worktrees.
- **A push, a tag, a release or a merge waits for the owner's yes.** The steps are in
  [docs/operations/release.md](docs/operations/release.md).

## When you change

| You change | Also do |
|---|---|
| a skill's rule | read it against every step, template and script that names the same thing |
| a prompt or a model that a harness run uses | measure it before and after: [bench/README.md](bench/README.md) |
| a command, an option or an exit code | [docs/reference/commands.md](docs/reference/commands.md) |
| a file KISS writes | [docs/reference/data.md](docs/reference/data.md) |
| an environment variable, a facts-file line or a limit | [docs/reference/settings.md](docs/reference/settings.md) |
| what a user sees | [docs/reference/kiss-fsd.md](docs/reference/kiss-fsd.md) |
| `skills/kiss-housekeeping/scripts/check_docs.py` | copy it to `tools/check_docs.py` and keep that file's `CONFIG` |
| the version | the four manifests together: [docs/operations/release.md](docs/operations/release.md) |

## Traps

- A session started with `--plugin-dir` on this repo writes `tsconfig.json` and `.claude-plugin/types/` here. Git
  ignores both.
- The mods API is early access: the types in `.claude-plugin/types/` of the running build are right, older docs are not.
- `claude plugin list` does not show a `--plugin-dir` plugin, so `kiss-doctor` reports KISS as missing in such a session.
- `codegraph affected` finds no tests here. Run the `--selftest` of each script you changed, and `claude plugin test .`
  for the mod. `prompt.py --selftest` compares the mod's git rule for a question with
  `skills/kiss-mini/references/handoff.md`: run it for a change to either.
