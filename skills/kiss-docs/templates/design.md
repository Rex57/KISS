# <Change name>: design

Status: draft | approved | built. Owner: <name>. Date: YYYY-MM-DD. Commit: <short hash>.
IDs: serves REQ-1 to REQ-<n> and KEEP-1 to KEEP-<n> of <the fsd's path, or "this page" in a system design, which defines them under Goals and Keep rules>; shared with <the brief's path, or "none">.

## Summary

<3 to 5 points: what changes, where, the main risk, how we test it.>

- <point>
- <point>
- <point>

## Context and current state

<What exists now: the parts, how they work together, what is wrong or missing. Cite files as `path:line`.>

```mermaid
flowchart LR
  A[<part>] --> B[<part>]
```

Figure: <the meaning of the figure in one line; each part and link in it is also in the text>.

## Goals and non-goals

- Goal: <...> (REQ-n).
- Non-goal: <...>.

## Change ledger

By part:

| Kind | Part | What changes | Why | REQ / KEEP |
|---|---|---|---|---|
| add | <part> | <...> | <...> | REQ-n |
| modify | <part> | <...> | <...> | REQ-n |
| remove | <part> | <...> | <...> | REQ-n |
| keep | <part> | stays as it is | <...> | KEEP-n |

By file:

| Kind | File | Change | Reason | REQ / KEEP |
|---|---|---|---|---|
| add | `<path>` | <...> | <...> | REQ-n |
| modify | `<path>` | <...> | <...> | REQ-n |
| remove | `<path>` | <...> | <...> | REQ-n |
| keep | `<path>` | none | <...> | KEEP-n |

## Keep rules

- KEEP-n: <the rule>. Files and interfaces not to touch: `<path>`, `<interface>`.

## Design details

<Interfaces (signatures, requests and answers), data (fields, types, migrations), flow (the order of calls, with a
Mermaid sequence figure and its Figure line when it helps).>

## Modules and interfaces

<In codebase-design's words: each module, its interface, its seams and its depth.>

| Module | Interface | Seam | Depth |
|---|---|---|---|
| <module> | <what callers use> | <where a test or an adapter plugs in> | <deep or shallow, and why> |

## Data

<What is stored, where, its owner, how long it is kept, and each migration.>

## Alternatives

| Option | Pros | Cons | Chosen |
|---|---|---|---|
| Do nothing | <...> | <...> | no |
| <option> | <...> | <...> | yes / no |

## Rejected options

- <option>: <the reason>. Decision: <the decision's title>.

## Risks

| Risk | Likelihood | Impact | What we do |
|---|---|---|---|
| <risk> | low / medium / high | low / medium / high | <...> |

## Rollout and rollback

- Rollout: <the steps, a switch or a stage, who watches what>.
- Rollback: <the steps back, and what happens to data written in between>.

## Security

<Who can do what, inputs from outside and their checks, secrets.>

## Privacy

<Personal data it touches, who sees it, how long it is kept.>

## Observability

<Logs, metrics and alerts that show it works or fails.>

## Test plan

| ID | Test | Kind (unit, integration, end-to-end, manual) |
|---|---|---|
| REQ-1 | <test name or check> | <kind> |
| KEEP-1 | <test that proves it still works> | <kind> |

## Open questions

- <question>, owner: <name>.
