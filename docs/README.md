# The map of the KISS docs

> Status: current · Owner: Rex57 · Reviewed: 2026-12-21

Start here. This page holds no facts: it leads you to the page that does.

## By question

| Question | Page |
|---|---|
| What is KISS, and how do I install it? | [README.md](../README.md) |
| What does KISS do, rule by rule? | [reference/kiss-fsd.md](reference/kiss-fsd.md) |
| How do I start a skill, and which options does it have? | [reference/commands.md](reference/commands.md) |
| Which settings, limits and times are there? | [reference/settings.md](reference/settings.md) |
| Which files does KISS write, and may I delete them? | [reference/data.md](reference/data.md) |
| What does a KISS word mean? | [reference/glossary.md](reference/glossary.md) |
| How do the parts fit, and where is the code? | [ARCHITECTURE.md](../ARCHITECTURE.md) |
| Which rules must always hold? | [SPEC.md](../SPEC.md) |
| Why is KISS built this way? | [decisions.md](decisions.md) |
| How do I run the tests? | [operations/run-the-tests.md](operations/run-the-tests.md) |
| How do I release a version? | [operations/release.md](operations/release.md) |
| Is a new model or a changed prompt better? | [bench/README.md](../bench/README.md); the results: [bench/report/result.md](../bench/report/result.md) |
| Who owns what? | [OWNERS.md](../OWNERS.md) |
| Which license holds for which release? | [README.md](../README.md#license) |
| What changed in a release? | the [release notes on GitHub](https://github.com/Rex57/KISS/releases); CHANGELOG.md (not written yet) |
| What comes next? | ROADMAP.md (not written yet) |

## By reader

- **New user:** the [README](../README.md), then the [glossary](reference/glossary.md), then the
  [commands](reference/commands.md). A tutorial is not written yet.
- **Someone who changes KISS:** [ARCHITECTURE.md](../ARCHITECTURE.md), [SPEC.md](../SPEC.md), then
  [run the tests](operations/run-the-tests.md).
- **Owner:** [decisions.md](decisions.md), [release.md](operations/release.md), [OWNERS.md](../OWNERS.md).
- **Agent:** [AGENTS.md](../AGENTS.md) holds the rules, and it links the rest.

## By kind

- **How-to:** [run the tests](operations/run-the-tests.md), [release](operations/release.md),
  [the benchmark](../bench/README.md)
- **Reference:** [FSD](reference/kiss-fsd.md), [commands](reference/commands.md), [settings](reference/settings.md),
  [data](reference/data.md), [glossary](reference/glossary.md), [SPEC.md](../SPEC.md), [OWNERS.md](../OWNERS.md)
- **Explanation:** [ARCHITECTURE.md](../ARCHITECTURE.md)
- **Log:** [decisions.md](decisions.md), [the benchmark results](../bench/report/result.md)

The skill files in `skills/` are the product, not docs: an agent reads them when it runs a skill.

## How we keep docs

- Each fact has one home. Other pages link to it.
- Each page has a status line. Change its `Reviewed` date only after you read the whole page against the code.
- A fact from the code ends with its evidence, for example `(confirmed: <file>:<line>)`. The commit at the top of the
  page is the version that was read.
- `python3 -I tools/check_docs.py .` checks links, status lines, old names and this map. Run it before each commit.
- The full standard is in [skills/kiss-housekeeping/standard.md](../skills/kiss-housekeeping/standard.md).
