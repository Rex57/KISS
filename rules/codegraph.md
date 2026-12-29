---
trigger: always_on
---

## CodeGraph — the rule

**Installer trap:** `codegraph install` adds a `CODEGRAPH_START`/`CODEGRAPH_END` block to your instructions file: delete it;
this rule holds its content.

**Which index.** Decide once per checkout, before the first query. `W` = `git rev-parse --show-toplevel` in the folder
of the files you read or edit. `W/.codegraph/` exists → use it. Else, when `W` is a git worktree whose main checkout
has an index → run `codegraph init "W" </dev/null` now. Else skip CodeGraph: indexing is the user's decision.
`codegraph status "W"` must print `Project: W`; any other path is another branch's index, and every other command then
answers from it with no warning.

**Every call names `W`:** CLI `-p "W"`; `status`, `sync` and `init` take `"W"` as their argument; MCP
`projectPath: "W"`. Never rely on the shell's folder or the MCP server's default project. A result "from a different
git worktree (<path>)" is W's when that path is W; any other path is the wrong index.

**Keep it fresh:** a worktree runs no watcher. Once you have edited, sync in the same command as each question:
`codegraph sync -q "W"; codegraph explore -p "W" "<names>"` (give it a long timeout after a large change).

**CodeGraph for code you do not know yet:** how an area works, what calls a function, what a change breaks →
`codegraph explore -p "W" "<names or question>"`; one function you cannot place → `codegraph node -p "W" <name>` (a
method as `Class.method`); the tests for changed files → `codegraph affected -p "W" <files>`.

**Read or search directly when you know the file or the exact text**, and for a literal, a count or a file CodeGraph
does not index (`codegraph files -p "W" --format flat --no-metadata` lists what it does). A CodeGraph answer is
the code itself: search for the same name again only when it found nothing.

**`callers` is incomplete:** it misses a method called on an untyped parameter or value, and a call through `getattr`
or an index with a string. 0 callers proves nothing: with 0 callers or two or more definitions, and before a delete,
rename or signature change, run `cgcallers NAME -p "W"` and read every `[grep only]` and `[lsp]` line. Neither reads a
template, an XML or a config file: search those for the name as text. Ask `explore` with names, not a sentence.

**Subagents** get in their brief `W`, indexed and status-checked, the exact commands with `-p "W"`, and
`codegraph sync -q "W"` after their edits; paste no code into it. Before you accept the work, check its changes by script:
`cgcallers` on each name it deleted, renamed or re-signed (in a KISS run, `callcheck.py` on its commits).
