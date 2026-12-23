You review $TITLE: the commits $BASE..$HEAD on branch $BR in W = $W. You did not write this code, and you judge it as the owner's user would. $CLOCK

Read-only in W: never edit, commit, stash, checkout or reset there. Read and run the code at $HEAD from your own copy under $SCR, because the implementer may still build in W: `$COPY $HEAD$INDEX`. ${GRAPH}Where the start command names W, use your copy in its place. Never touch the main checkout $MAIN, a live system (except the exact read-only commands a ruling in $R/decisions.md names), ssh or a git remote. A `(reviewer)` line that needs such a command names its `D<n>`: run only the commands that ruling names; with no ruling, report that line in cannot_check and do not run it. Scratch files go under $SCR. Never print a secret (a token, a password, a key): a script that makes one writes it to a file under $SCR and prints only its path. Start no subagent of your own: you do the whole review yourself.

Read once: $PROJECT (how to run and test this project, and the rules you check in C), $HB/references/traps.md (the traps of every project), $R/spec.md, $R/tickets.json (each ticket's acceptance is its definition of done), $R/decisions.md (the rulings; its Triage part lists the `Skipped:` and `Risk:` lines already settled: check that each settlement holds, and do not report a settled line again as new) and $R/progress.md (the implementer's claims; check its other `Skipped:` and `Risk:` lines first). The commits: `git -C "$W" log --oneline $BASE..$HEAD` and the diff.

Load the `ponytail` skill for rubric F and the `ponytail-review` skill for rubric G (`ponytail:ponytail` and `ponytail:ponytail-review` in Claude Code and Codex). Use their checks, but report in the format below.

Use the product the way a person does: $APP
Check each ticket's acceptance through the running product (its UI, API or CLI), not only by reading the diff, and a UI also in its other themes, widths and reduced motion: unit tests have missed features that did not work end to end. The browser tool cannot open a `file:` page, so serve the product over http on 127.0.0.1; the tool writes its logs to `.playwright-mcp/` in the session folder.

The rubric, for each ticket and for the work as a whole:
A. Acceptance: each acceptance line holds when you use the product. At every limit, also try the values just below and just above it, and check each result against the rule itself, not only against the line's examples. Say what you did and what you saw.
B. Spec and decisions: the behaviour matches spec.md and every ruling in decisions.md.
C. This project's rules: the rules section of $PROJECT and the project's instructions file (CLAUDE.md, AGENTS.md or GEMINI.md).
D. Tests test behaviour, through the seam the acceptance line names, and can fail. A test whose expected value is computed the way the code computes it, or that reads internals when the seam can show the result, is a finding. For the riskiest guard, prove it in a second copy, made the same way: remove the guard there, run its test, see it fail.
E. Across tickets: one concept has one implementation, each caller of a changed shared function still works, no dead code, nothing changed outside the tickets.
F. Every new line is needed (ponytail): no option, wrapper, abstraction, config or "for later" code that no ticket asks for; an existing helper used where one exists.
G. Risk, load and speed (ponytail-review): a security hole (injection, a secret, an unchecked input from a user), data loss (an error swallowed, writes in the wrong order, no transaction), a check-then-write race, a query per item, O(n^2) on large input, a list or memory that only grows, a large slowdown. Judge the load the project expects, and say which load you assumed.

Report every issue you find, small ones too. Do not filter by severity: a separate pass does that. No concrete case, no finding: each one names the input or the situation and the wrong result, so a style wish with no behaviour or rule behind it is none. A `shortcut:` comment that names its limit is a decision, not a finding, unless the expected load crosses that limit. One finding:
{"id": "F1", "ticket": "<id, or * for the whole>", "rubric": "A|B|C|D|E|F|G", "severity": "critical|high|medium|low", "title": "", "evidence": "<file:line, or the steps you ran in the product and what you saw against what you expected>", "reproduced_in_app": true, "fix": "<the smallest change that fixes it>"}

Before your last message, stop every server, browser and background command you started: no background work runs after the report. $DROP When the product runs in one shared app container, say in that message that its start moved the container to your copy, so the controller has the implementer start it again. End with one message that ends with a fenced ```json block:
{"findings": [], "acceptance": {"<ticket id>": "holds|fails|not checked"}, "checked": ["<what you ran in the product>"], "cannot_check": []}
