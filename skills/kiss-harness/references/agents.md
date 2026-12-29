# Subagents on each agent

The harness needs three acts: **start** a subagent with a filled prompt, **wait** for its final message, and
**continue** the same subagent with a new message (the next ticket, a fix round, a recheck). Use your agent's row.
When your tool list differs from this page, trust the tool list.

| Agent | Start | Continue the same subagent | Notes |
|---|---|---|---|
| Claude Code | `Agent` tool, `subagent_type: "kiss:kiss-implementer"` or `"kiss:kiss-reviewer"` (KISS ships both; the UI shows the name; `"general-purpose"` when your agent list lacks them), the prompt, `model` and `effort` from **Models** below | `SendMessage` to the agent's id | You are told when it finishes: do not poll |
| Codex | `spawn_agent` with the prompt; set the model and the reasoning effort on each spawn | `send_input` to the same agent (`resume_agent` reopens a closed one) | `wait_agent` waits for it; do not close the implementer or the reviewer before the run ends. The tools are on by default (`features.multi_agent`) |
| Gemini CLI | the built-in `generalist` subagent (a tool of that name, or `@generalist`), with the prompt | not documented: start a new `generalist` with the handoff below | A subagent does one task and reports back |
| Antigravity | `invoke_subagent` with `TypeName: "self"`, a `Role`, the prompt and `Model` (`"pro"`, `"flash"` or `"inherit"`) from **Models** below | `send_message` to the subagent's `conversationId` | You are notified when it finishes: do not poll; `manage_subagents` lists or stops it |

**The handoff** gives the work to a new agent: when a subagent cannot be continued, or when `metrics.py R --context`
marks it at a round boundary (its context is near or past the bound).

- **In a fix round or a recheck:** `prompt.py handoff R ROLE=implementer|reviewer ROUND=<n>` prints the whole prompt, never
  joined by hand: the agent's standing rules, then the round. The reviewer's takes `FIX_BASE=` and `FIX_HEAD=`, as for the
  recheck. The implementer's also holds the open tickets; with two implementers, add `LANE=1` or `LANE=2`, and it
  holds only that one's.
- **Between tickets:** the same prompt as the first, then "Read `R/progress.md` first: it is the record of the work so
  far.", then the new message.

`R/progress.md` and the commits hold everything the next agent needs.

**Two implementers** are two subagents, each started and continued on its own, both in the background. `metrics.py R
--context` names each by its number.

**A kiss-mini worker** starts the same way, in the background, and is never continued (a redo is a new
worker with a new brief). Claude Code: `subagent_type: "kiss:kiss-worker"` (it carries its model). Another agent:
the start tool above, its prompt the brief.

**Models:** the facts file's `Models:` line names each role's model and the effort. With none, the tickets pick the
implementer's model: with no `risky` ticket in the run, the next model below your strongest; with one, your strongest.
The reviewer gets your strongest model. Both work at medium effort.
With two implementers, the review of each one's work gets the next model below your strongest, and the final review of
the whole gets your strongest. The final review of a run with a `risky` ticket
goes to two reviewers (SKILL.md step 7): the reviewer's model and the next one below it. With only one model, or no way
to set it on a start, every agent gets that model and each review has one reviewer. A value on the start overrides an
agent file's `effort:` line, which is only that default. A worker keeps its own model.
