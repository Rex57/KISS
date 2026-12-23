# Benchmark results

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Averages for each form of KISS and each model, newest first. The commands write this page, with names and numbers only.
How the benchmark works and what the numbers do not say: [the benchmark](../README.md). Cost is at API prices.

## 2026-12-23: KISS 4 before and after the split-agent work (m7)

The implementer's prompt grew from 3,280 to 3,960 characters: the queue for heavy tests, two implementers, and the tests of a ticket in one call. Rule set before the runs: no ticket check lost, edge cases at most 5 points lower, time and cost at most 15% higher. The new prompt passes: the same ticket checks, edge cases 2 points lower, and no clear difference in time or cost (6 pairs). Each run is one agent on one ticket, so this does not test two implementers. Two rounds only: it can find a large change, not a small one.

12 runs of 3 tasks (guard, proof, scan), Claude Code 2.1.357, Darwin with 8 cores, 4 runs at the same time.

| KISS | Model and effort | Runs | Ticket checks | Edge cases | Minutes | Cost | Product lines |
|---|---|---|---|---|---|---|---|
| 84e58ed | sonnet-5-6, medium | 6 | 100% | 87% | 3.6 | $0.61 | 75 |
| bb02945 | sonnet-5-6, medium | 6 | 100% | 85% | 3.2 | $0.58 | 69 |

- **84e58ed:** KISS at 84e58ed
- **bb02945:** KISS at bb02945

## 2026-12-23: KISS 4 against KISS 3 and a plain request (m4)

Version 4 is the short prompt on Sonnet 5.6; version 3 ran on Opus 5.5. Rule set before the runs: no ticket check lost, edge cases at most 3 points lower, time and cost at least 15% lower. Version 4 passes: 56% less time (6 pairs), 68% less cost, 14 points more edge cases (9 pairs). The model brings the lower cost and the edge cases, the short prompt most of the time (see m3). Against the plain request on the same model: 30% less product code, no clear difference in cost or edge cases, less time in 5 of 6 pairs. Single tickets only, with no review and no fix round.

27 runs of 3 tasks (guard, proof, scan), Claude Code 2.1.354 and 2.1.356, Darwin with 8 cores, 4 runs at the same time. 6 of them come from an earlier benchmark: they count for checks, cost and lines, not for minutes.

| KISS | Model and effort | Runs | Ticket checks | Edge cases | Minutes | Cost | Product lines |
|---|---|---|---|---|---|---|---|
| bare | sonnet-5-6, medium | 9 | 100% | 88% | 5.1 | $0.64 | 102 |
| kiss | opus-5-5, medium | 3 | 100% | 73% | not timed | $1.81 | 61 |
| v3 | opus-5-5, medium | 6 | 100% | 70% | 8.6 | $1.89 | 65 |
| v4 | sonnet-5-6, medium | 9 | 100% | 85% | 3.5 | $0.60 | 71 |

- **bare:** the ticket as a plain request: no KISS, no user settings, no plugins
- **kiss:** KISS 3.1.0 with the user's own setup, its implementer prompt as released
- **v3:** KISS 3.1.1, the last version 3, with the user's own setup
- **v4:** KISS 4.0.0 with the user's own setup, at the commit before its docs and version number

## 2026-12-22: The short implementer prompt (m3)

Three runs for each cell. In the 12 pairs of new runs the short prompt took 48% less time and 17% less cost, with the same checks and the same amount of code. Nearly all of the time gain is on Sonnet; Opus gained little time. In a second test, reviewers looked for 4 known faults: Opus 5.6 and Sonnet 5.6 found 2 to 3 each, and 3 together; Fable 5.2 found 1.

36 runs of 3 tasks (guard, proof, scan), Claude Code 2.1.354 and 2.1.355, Darwin with 8 cores, 4 runs at the same time. 6 of them come from an earlier benchmark: they count for checks, cost and lines, not for minutes.

| KISS | Model and effort | Runs | Ticket checks | Edge cases | Minutes | Cost | Product lines |
|---|---|---|---|---|---|---|---|
| kiss | opus-5-6, medium | 9 | 100% | 86% | 6.8 | $1.94 | 71 |
| kiss | sonnet-5-6, medium | 9 | 100% | 86% | 11.3 | $0.74 | 67 |
| short | opus-5-6, medium | 9 | 100% | 89% | 6.2 | $1.60 | 65 |
| short | sonnet-5-6, medium | 9 | 100% | 84% | 3.6 | $0.59 | 72 |

- **kiss:** KISS 3.1.0 with the user's own setup, its implementer prompt as released
- **short:** KISS 3.1.0 with the short implementer prompt

## 2026-12-22: Models, KISS against no KISS, and three variants (m2)

One run for each cell, so a small difference is noise. KISS against the plain request, 16 pairs: a third less product code (less in all 16), the same ticket checks, 24% more cost, 9% more time, and fewer edge cases passed (87% against 90%; lower in 5 pairs, higher in none). More effort (xhigh) gave Sonnet no better result. Three pairs each: with no CodeGraph steps KISS was faster and 18% cheaper with the same checks, and Code Mode changed nothing. Three pairs are too few to decide.

41 runs of 4 tasks (guard, proof, record, scan), Claude Code 2.1.354 and 2.1.355, Darwin with 8 cores, 4 runs at the same time.

| KISS | Model and effort | Runs | Ticket checks | Edge cases | Minutes | Cost | Product lines |
|---|---|---|---|---|---|---|---|
| bare | opus-5-5, medium | 4 | 100% | 88% | 8.5 | $1.47 | 93 |
| bare | opus-5-6, medium | 4 | 100% | 91% | 5.2 | $1.26 | 107 |
| bare | sonnet-5-6, medium | 4 | 100% | 91% | 7.0 | $0.57 | 78 |
| bare | sonnet-5-6, xhigh | 4 | 100% | 91% | 13.7 | $1.34 | 88 |
| codemode | opus-5-6, medium | 3 | 100% | 88% | 8.7 | $2.02 | 57 |
| kiss | opus-5-5, medium | 4 | 100% | 80% | 6.2 | $1.68 | 52 |
| kiss | opus-5-6, medium | 4 | 100% | 89% | 8.7 | $1.85 | 60 |
| kiss | sonnet-5-6, medium | 4 | 100% | 91% | 9.8 | $0.65 | 62 |
| kiss | sonnet-5-6, xhigh | 4 | 100% | 89% | 12.7 | $1.58 | 59 |
| lean | opus-5-6, medium | 3 | 100% | 85% | 6.1 | $1.54 | 70 |
| nograph | opus-5-6, medium | 3 | 100% | 85% | 5.8 | $1.67 | 69 |

- **bare:** the ticket as a plain request: no KISS, no user settings, no plugins
- **codemode:** KISS 3.1.0 in Code Mode
- **kiss:** KISS 3.1.0 with the user's own setup, its implementer prompt as released
- **lean:** an earlier short prompt, with no CodeGraph index and no word on the smallest change
- **nograph:** KISS 3.1.0 with every CodeGraph step and its index taken out
