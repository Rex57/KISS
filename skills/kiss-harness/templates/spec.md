# <Product name>: product spec

Owner: <name>. Date: <date>. Status: draft | agreed (<date>).

What a person can do and see, and why: not a technical design. The rules for each section are in
`references/spec-and-tickets.md`. An early error here spreads into every ticket, so keep the technical detail to
the decisions the owner made.

## Problem

<The problem, from the user's point of view, in one paragraph. Who has it.>

## Solution

<The solution, from the user's point of view.>

## User stories

<A long numbered list that covers every part of the feature:>
1. As a <actor>, I want <feature>, so that <benefit>.

## Implementation decisions

<The modules to build or change, their interfaces, schema changes, API contracts. No file paths and no code. An
owner's ruling is named by its `D<n>` in decisions.md. For each one-way door: the options rejected, and why.>

## Security, privacy, observability

- Security: <what the feature exposes or trusts, and its guard; or "no change">
- Privacy: <the personal data it reads, stores or sends; or "none">
- Observability: <how the owner sees that it works or fails in use: a log, a metric, an error message>

## Testing decisions

<What a good test is here (behaviour through a public interface, never internals). The seams the tests go through, by
their `D<n>`. Similar tests in the repo to copy.>

## Rules it must keep

<The project rules that this feature touches, one line each, and the `D<n>` of each ruling it must keep.>

## Out of scope

<What is left out on purpose, and where it may come later.>

## Done means

<How the owner checks it: the steps in the running product. Each step names a place that shows its data: look there first,
because a filter, a test mark or a role can hide it.>
