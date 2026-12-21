# Glossary: the names KISS uses

> Status: current · Owner: Rex57 · Reviewed: 2026-12-21

Commit: 417e8868b70d.

One name for each thing. The docs gate reads the "Old names" column: a living page that uses an old name fails.

## People and agents

| Name | Means | Old names |
|---|---|---|
| owner | The person KISS works for. Only the owner passes a gate. (confirmed: skills/kiss-harness/SKILL.md:216) | |
| controller | The main session of a harness run. It writes no product code. (confirmed: skills/kiss-harness/SKILL.md:9-11) | |
| implementer | The one subagent that builds the tickets and gets each fix. (confirmed: skills/kiss-harness/SKILL.md:9-11) | |
| reviewer | The one subagent that uses the running product and reports each issue. (confirmed: skills/kiss-harness/SKILL.md:9-11) | |
| worker | The background subagent that does one side task. (confirmed: skills/kiss-mini/SKILL.md:10) | |
| host | The background Claude Code session that starts the workers of a repo. (confirmed: skills/kiss-mini/SKILL.md:15) | |

## A harness run

| Name | Means | Old names |
|---|---|---|
| run | One pass of `kiss-harness`, from the questions to the merge. Its folder is `.kiss/runs/<date>-<name>/`. (confirmed: skills/kiss-harness/SKILL.md:58) | |
| facts file | `.kiss/project.md`: how to run, test and check this one project. (confirmed: skills/kiss-harness/SKILL.md:42) | |
| decision | A choice that is costly to undo, with a number `D<n>`. (confirmed: skills/kiss-harness/SKILL.md:210) | |
| gate | A fixed point where the owner says go. It has a name and no number. (confirmed: skills/kiss-harness/SKILL.md:216) | |
| ticket | One piece of work with its acceptance lines, in `tickets.json`. (confirmed: skills/kiss-harness/SKILL.md:82) | |
| risky ticket | A ticket with a review of its own before the final review. (confirmed: skills/kiss-harness/SKILL.md:140) | |
| seam | The place where a test meets the code. Each acceptance line names one. (confirmed: skills/kiss-harness/SKILL.md:86) | |
| seed | CodeGraph's output for a ticket, saved for the implementer. (confirmed: skills/kiss-harness/scripts/briefs.py:8) | |
| mutant | A fault put in on purpose, to see a test fail. (confirmed: skills/kiss-harness/templates/implementer.md:20) | |
| remote proof | The full test on the project's own CI, started by the controller. (confirmed: skills/kiss-harness/references/remote-proof.md:6) | |
| full check | The project's whole test run, done by the controller at the close. (confirmed: skills/kiss-harness/references/close.md:12) | |

## Side tasks

| Name | Means | Old names |
|---|---|---|
| kiss-mini | The skill and the Claude Code mod for side tasks. (confirmed: skills/kiss-mini/SKILL.md:3) | kiss-mini-agent |
| brief | The short text a worker starts from. (confirmed: skills/kiss-mini/references/handoff.md:18) | |
| task folder | `.kiss/mini/<id>/` in the main checkout: the brief, the scratch files and the report of one task. (confirmed: skills/kiss-mini/references/handoff.md:4) | |

## Docs and memory

| Name | Means | Old names |
|---|---|---|
| home | The one page that holds a fact. (confirmed: skills/kiss-housekeeping/standard.md:19) | |
| living page, log, record, history | The four kinds of docs page. (confirmed: skills/kiss-housekeeping/standard.md:42-45) | |
| map | `docs/README.md`: the page that leads each reader to the right page. (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:23) | |
| docs gate | The script that checks the docs: `tools/check_docs.py`. (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:7) | |
| FSD | The functional specification: what the product does, as `REQ-n` and `KEEP-n` lines. (confirmed: skills/kiss-docs/templates/fsd.md:51) | |
| fold | To put a built change into the living FSD. (confirmed: skills/kiss-docs/SKILL.md:69) | |
| back-fill | To write the missing pages of a product from its code. (confirmed: skills/kiss-docs/references/back-fill.md:3) | |
| kiss-dream | The skill that tidies an agent's memory. (confirmed: skills/kiss-dream/SKILL.md:26) | kiss-tidy-up-memory |
| the guard | The script that makes every write to a memory folder. (confirmed: skills/kiss-dream/SKILL.md:26) | |
| user-only skill | A skill that only the owner can start. (confirmed: skills/kiss-doctor/SKILL.md:4) | |
