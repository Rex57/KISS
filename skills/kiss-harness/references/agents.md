# Subagents on each agent

The harness needs three acts: **start** a subagent with a filled prompt, **wait** for its final message, and
**continue** the same subagent with a new message (the next ticket, a fix round, a recheck). Use your agent's row.
When your tool list differs from this page, trust the tool list.

| Agent | Start | Continue the same subagent | Notes |
|---|---|---|---|
| Claude Code | `Agent` tool, `subagent_type: "kiss:kiss-implementer"` or `"kiss:kiss-reviewer"` (KISS ships both; the UI shows the name; `"general-purpose"` when your agent list lacks them), the prompt, `model` and `effort` from **Models** below | `SendMessage` to the agent's id | You are told when it finishes: do not poll |
| Codex | `spawn_agent` with the prompt; set the model and the reasoning effort on each spawn | `send_input` to the same agent (`resume_agent` reopens a closed one) | `wait_agent` waits for it; do not close the implementer or the reviewer before the run ends. The tools are on by default (`features.multi_agent`) |
| Gemini CLI | the built-in `generalist` subagent (a tool of that name, or `@generalist`), with the prompt | not documented: start a new `generalist` with the handoff below | A subagent does one task and reports back |
| Antigravity | `invoke_subagent` with the prompt | not documented: start a new subagent with the handoff below | |

**The handoff, when a subagent cannot be continued, or when `metrics.py R --context` marks it at a round
boundary (its context is near or past the bound):** start a new one with the same prompt as the first, plus the
new message, plus: "Read `R/progress.md` first: it is the record of the work so far." In a fix round,
`prompt.py handoff R ROLE=implementer|reviewer ROUND=<n>` prints the whole prompt, never joined by hand. The implementer's
(the default ROLE): its standing rules without its per-ticket steps, then that round's fix prompt; while tickets are
still open, its whole prompt, the fix prompt, the continue text and a line that asks for both reports in one message,
the fix round's first. The reviewer's (with `FIX_BASE=` and `FIX_HEAD=`, as for the recheck): its standing prompt, the
progress line, the path of its last findings file `R/review-<n>.md` (`R/fix-<n>.md` in a round of owner decisions only), then round n's recheck prompt. `progress.md` and the commits hold everything the next agent needs; that is why the implementer
writes them after each ticket.

**A kiss-mini worker** starts the same way, in the background, and is never continued (a redo is a new
worker with a new brief). Claude Code: `subagent_type: "kiss:kiss-worker"` (it carries its model). Another agent:
the start tool above, its prompt the brief.

**Models:** the facts file's `Models:` line names each role's model and the effort. With none, the tickets pick the
implementer's model: with no `risky` ticket in the run, the next model below your strongest; with one, your strongest.
The reviewer gets your strongest model. Both work at medium effort. The final review of a run with a `risky` ticket
goes to two reviewers at the same time (SKILL.md step 7): the reviewer's model and the next one below it. With only one
model, or no way to set it on a start, every agent gets that model and each review has one reviewer. A value on the start overrides an agent file's `effort:` line, which
is only that default. A worker keeps its own model. The reviewer starts no subagent of its own. The severity pass runs
in the controller itself.
