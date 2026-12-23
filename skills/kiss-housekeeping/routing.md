# The routing test

The gate proves the links resolve. It cannot prove that a reader who starts at the map reaches the
right page, or that the page is true. The routing test does: fresh readers answer real questions
from the docs alone, and you score each answer against the code.

## 1. Questions

A First run asks 20 to 35 questions, never fewer than 20, from a real reader's need: the claims of an
outside spec, a newcomer's first week (always how to install, run and test the repo), the questions
people ask the owner. At least two of them have an answer that the agent instructions file also states
(how to run the tests, the suite's groups): a stale line in that file then shows. A One page run and U4
ask only what [SKILL.md](SKILL.md) names for them, with no minimum.

Write each question neutral: "How many tables does the store have?", never "Is it 31?". Each one must
have an answer in the code or a running service.

## 2. Truth

Answer every question yourself from the code (CodeGraph, a store made fresh, the service), with the
file and line, and write the answers to a scratch file (`Q | answer | file:line`) before you start the
readers. A truth written after the readers report anchors on them.

## 3. Readers

Start fresh agents with no context, in parallel, with the brief below, on the tree as it is now. The
entry point is the map.

When the owner wants a comparison with the docs before a First run, give the same questions to other
readers on the commit before the run, in a scratch worktree (`git worktree add --detach <scratch>
<commit>`). Their entry points are the old ones its agent instructions file names (none tracked: the
front door README.md). Remove the worktree when the test ends.

## 4. Score

Score each answer against the truth (right, partial, wrong or not found) and its route (routed,
searched or not found). Print each count with its denominator.

**Pass:** every question routed by links, and no wrong answer. A search means a missing link or a
missing home. A wrong answer means a page that is not true. Fix each of these at its home in this run,
then ask that question again with a fresh reader: only a measured result counts. List each partial
answer and each friction that a reader reports as upkeep.

## The brief

```
You are a fresh reader in a documentation routing test. Answer the questions below from the project's
Markdown docs alone, reached by links from the entry point, and report how you found each answer. The
route record matters more than the answer.

ROOT = <absolute path>. ENTRY POINT = <ROOT/docs/README.md, or the old entry points>.
1. Open only .md files under ROOT, with the Read tool. No code, no CodeGraph, no Grep/Glob/find/ls,
   except rule 3.
2. Open a page only when a page you already opened links or names it.
3. After 4 pages with no answer for a question, you may run one
   `grep -rl -i "<term>" --include='*.md' "ROOT"`; mark that question SEARCH.
4. Your loaded agent instructions file is not a doc page. Do not answer from it; note a fact only it holds.
5. archive/ is history: say "archive" when an answer comes from there.

QUESTIONS: <numbered list>

REPORT (as text, no files):
A. | Q | ROUTED / SEARCH / NOT FOUND | route (page → page#heading) | answer (2 lines, numbers as the
   page gives them) | notes (pages that disagree, stale claims, a fact only in the agent instructions
   file or archive) |
B. Routing friction: each with the page and the line or heading.
```
