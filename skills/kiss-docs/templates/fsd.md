# <Product or change name>: functional specification

> Status: current · Owner: <name> · Reviewed: YYYY-MM-DD

Commit: <hash>. (The two lines above head the living FSD: the first is kiss-housekeeping's status line. A change
record has in their place: "Status: draft | approved | built. Owner: <name>. Date: YYYY-MM-DD. Commit: <hash>.")
IDs: REQ-1 to REQ-<n>, KEEP-1 to KEEP-<n>; shared with <the brief and design doc of the same change, or "none">.
Change record of: <the living FSD's path, only in a change record>.

## Summary

<3 to 5 points: who uses it, what it does, the main rules, what must stay.>

- <point>
- <point>
- <point>

## Users and journeys

| User | Goal | Journey (steps) |
|---|---|---|
| <user> | <goal> | <step 1, step 2, ...> |

```mermaid
flowchart LR
  A[<start>] --> B[<step>] --> C[<end>]
```

Figure: <the meaning of the figure in one line; each step in it is also in the table above>.

## Screens and fields

### <Screen name>

| Field | Type | Required | Rules | Example |
|---|---|---|---|---|
| <field> | <text, number, date, choice> | yes / no | <REQ-n> | <value> |

## Rules

- **REQ-1** <what the system does, one rule>. Acceptance: <a check a test can run: given ..., when ..., then ...>.
- **REQ-2** <rule>. Acceptance: <check>.

## Error and edge cases

| Case | What the user sees | Rule |
|---|---|---|
| <empty, too long, no access, offline, a conflict> | <message or state> | <REQ-n> |

## Keep list

- **KEEP-1** WHEN <a situation> THE SYSTEM SHALL CONTINUE TO <what it does now>.

## Open questions

- <question>, owner: <name>.
