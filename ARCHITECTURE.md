# KISS architecture

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 2266ddea1d7c.

This page says how the parts of KISS fit, and it holds the one [code map](#the-code-map). Other facts have other homes:
[what KISS does for a user](docs/reference/kiss-fsd.md), [every command](docs/reference/commands.md),
[every file KISS writes](docs/reference/data.md), [the settings](docs/reference/settings.md),
[the rules that must hold](SPEC.md), [the reasons](docs/decisions.md) and [the words](docs/reference/glossary.md).

Each claim ends with a mark. "Confirmed" names the line that shows it, "inferred" names its basis, and "not confirmed"
says why nothing shows it.

## The parts

| Part | What it is | Evidence |
|---|---|---|
| Manifests | One small file per agent. It tells that agent that the folder is a plugin. | (confirmed: .claude-plugin/plugin.json:1-32, .codex-plugin/plugin.json:1-40, gemini-extension.json:1-5, .antigravity-plugin/plugin.json:1-26) |
| Skills | Eight folders under `skills/`. The `SKILL.md` of each one is the text that the agent follows. | (confirmed: skills/kiss-harness/SKILL.md:7-15, skills/kiss-doctor/scripts/doctor.py:36-41) |
| Scripts | Python files that the skill text tells the agent to run with `python3 -I`. They do the parts that need an exact result. | (confirmed: skills/kiss-harness/SKILL.md:13, skills/kiss-doctor/SKILL.md:46, skills/kiss-housekeeping/SKILL.md:26) |
| Shared rules | The CodeGraph rule, the feedback rule, and the script that prints the feedback rule. | (confirmed: rules/codegraph.md:1, rules/feedback.md:1-4, rules/feedback.py:1-10) |
| Named subagents | Three agent files for Claude Code: implementer, reviewer, worker. | (confirmed: .claude-plugin/plugin.json:23-27) |
| The kiss-mini mod | A module that runs inside Claude Code and takes side tasks. | (confirmed: .claude-plugin/plugin.json:19-22, mods/kiss-mini/hooks.json:1-4) |
| The owner's tool | `kiss-check-update`, for this repo only. It compares Matt Pocock's skills, ponytail, CodeGraph and the mods API with their newest versions. | (confirmed: .claude/skills/kiss-check-update/SKILL.md:1-13) |

The steps are text, because the agent does the work. A check that must give the same answer each time is a script
(inferred: the split between the SKILL.md files and the scripts folders). The reasons are in
[the decision log](docs/decisions.md).

## One plugin for four agents

| Agent | It reads | It loads | Evidence |
|---|---|---|---|
| Claude Code | `.claude-plugin/plugin.json`; `marketplace.json` beside it for the install | The three subagents and the mod. It names ponytail and Matt Pocock's skills as optional plugins. | (confirmed: .claude-plugin/plugin.json:19-31, .claude-plugin/marketplace.json:7-17) |
| Claude Code | The same manifest, which names no skills path | The skills, as `kiss:<skill>` | (confirmed: mods/kiss-mini/register.tsx:1089-1090, skills/kiss-doctor/scripts/doctor.py:101-106) |
| Codex | `.codex-plugin/plugin.json`; `.agents/plugins/marketplace.json` for the install | The skills, from `./skills/` | (confirmed: .codex-plugin/plugin.json:19, .agents/plugins/marketplace.json:3-9) |
| Gemini CLI | `gemini-extension.json`, which names no skills path | The skills in the extension's folder | (inferred: skills/kiss-doctor/scripts/doctor.py:118-121 looks for skills in each extension folder) |
| Antigravity | `.antigravity-plugin/plugin.json`, which names no skills path | The skills | (not confirmed: no line of the repo shows what Antigravity loads from a plugin folder) |

- Only the Claude Code manifest names the subagents and the mod (confirmed: .claude-plugin/plugin.json:19-27, .codex-plugin/plugin.json:19, gemini-extension.json:1-5, .antigravity-plugin/plugin.json:1-26).
- The other agents start a subagent with their own tool and the same prompt text (confirmed: skills/kiss-harness/references/agents.md:7-12).
- All four manifests carry the same version, and `prompt.py` reads it from the first one it finds (confirmed: skills/kiss-harness/scripts/prompt.py:42, 155-163).
- No manifest loads the CodeGraph rule. The user's own global instructions hold it, and `kiss-doctor setup` puts it there (confirmed: skills/kiss-harness/SKILL.md:50-51, skills/kiss-doctor/scripts/doctor.py:579-583).

One `skills/` folder serves all four agents, so a rule changes in one place (inferred: no second copy of a skill is
in the repo).

## How skills use each other

A skill can read a file of another skill by its path. So a move of one of these files breaks its readers (inferred: the
paths that the cited lines name).

| Skill | Uses | Evidence |
|---|---|---|
| kiss-harness | At the close: the Upkeep of kiss-housekeeping and the FSD job of kiss-docs | (confirmed: skills/kiss-harness/references/close.md:5-11) |
| kiss-harness | For work outside the tickets: kiss-mini and its brief format | (confirmed: skills/kiss-harness/references/side-tasks.md:3-9) |
| kiss-mini | `agents.md` of kiss-harness, to start a worker on an agent with no named subagents | (confirmed: skills/kiss-mini/SKILL.md:70-71) |
| kiss-docs | `standard.md` of kiss-housekeeping, for the home of each page | (confirmed: skills/kiss-docs/SKILL.md:29-32) |
| kiss-housekeeping | `back-fill.md` and the fold of kiss-docs, to write a page that is missing | (confirmed: skills/kiss-housekeeping/SKILL.md:72) |
| kiss-system-design | The design template of kiss-docs. Its run plan gives requests to kiss-harness. | (confirmed: skills/kiss-system-design/SKILL.md:60-61, 72-76) |
| kiss-code-clean | `cgcallers.py` of kiss-harness. Each pick becomes a harness run or a kiss-mini task. | (confirmed: skills/kiss-code-clean/SKILL.md:50-52, 78-79) |
| kiss-dream | `standard.md` of kiss-housekeeping, and its routing test as the recall test | (confirmed: skills/kiss-dream/SKILL.md:65-67, 85-88) |
| Every skill | `rules/feedback.py` as its last step. It prints nothing when the feedback mode is off. | (confirmed: rules/feedback.py:7-9, 20-22, skills/kiss-harness/SKILL.md:197-199) |

## The three named subagents

| Subagent | Started by | Model and effort in its file | Evidence |
|---|---|---|---|
| `kiss-implementer` | The controller of a harness run | No model; medium effort | (confirmed: claude-agents/kiss-implementer.md:1-13) |
| `kiss-reviewer` | The controller of a harness run | No model; medium effort | (confirmed: claude-agents/kiss-reviewer.md:1-11) |
| `kiss-worker` | The kiss-mini host, or the kiss-mini skill when the mod is not there | Sonnet; medium effort | (confirmed: claude-agents/kiss-worker.md:1-11, mods/kiss-mini/register.tsx:831-836, skills/kiss-mini/SKILL.md:65-66) |

These files are short on purpose: the whole brief comes in the prompt (confirmed: claude-agents/kiss-implementer.md:10-13, claude-agents/kiss-worker.md:9-11).
The controller sets the model and the effort of the implementer and the reviewer at the start. With no `Models:` line in the facts file, a run with no risky ticket is built by the next model below the strongest, and the final review of a run with one has two reviewers on two models (confirmed: skills/kiss-harness/references/agents.md:28-34).

## A harness run

```mermaid
flowchart TD
  O["Owner"] <-->|"decisions and gates"| C["Controller: the main session"]
  C -->|"spec, decisions, tickets, fix lists"| R[("Run folder R")]
  R -->|"prompt.py fills a template"| C
  C -->|"prompt, continue, fix round"| I["Implementer subagent"]
  C -->|"prompt, recheck"| V["Reviewer subagent"]
  I -->|"one commit per ticket"| W[("Worktree W")]
  I -->|"progress.md, passes"| R
  W -->|"its own copy of the head"| V
  V -->|"findings in its last message"| C
  C -->|"merge after the owner's yes"| M[("Main branch")]
```

Figure: the controller stands between the owner and the two subagents, and the run folder R holds everything they pass on.

- The **controller** is the user's main session. It writes the spec and the tickets, sorts the findings, and never writes product code (confirmed: skills/kiss-harness/SKILL.md:9-11).
- The **implementer** builds in W, a git worktree on its own branch (confirmed: skills/kiss-harness/SKILL.md:96-97, skills/kiss-harness/templates/implementer.md:5).
- The **reviewer** only reads W. It runs the product from its own copy of the head, because the implementer can still build in W (confirmed: skills/kiss-harness/templates/reviewer.md:3).
- A fix goes back to the same implementer and a recheck to the same reviewer, because that agent has the context (confirmed: skills/kiss-harness/SKILL.md:228-230).
- A full context is an exception. `metrics.py --context` marks the agent, and a new one starts with the text of `prompt.py handoff` and reads `progress.md` first (confirmed: skills/kiss-harness/references/agents.md:14-22, skills/kiss-harness/scripts/metrics.py:69).
- A run of more than 8 tickets gets a new implementer after every second turn (confirmed: skills/kiss-harness/SKILL.md:129-131).
- A risky ticket gets a review of its own, from a new reviewer (confirmed: skills/kiss-harness/SKILL.md:137-143, 148-149).
- The merge is built in a second worktree beside the main checkout. Then main moves to that commit by a fast-forward (confirmed: skills/kiss-harness/references/close.md:47-57).

### The files that pass between them

R is `<repo>/.kiss/runs/<run>/` and W is `<repo>/.kiss/worktrees/<run>/` (confirmed: skills/kiss-harness/SKILL.md:56, 96). The form of
each file is in [the data reference](docs/reference/data.md).

| File in R | Written by | Read by | Evidence |
|---|---|---|---|
| `spec.md` | Controller | Implementer, reviewer | (confirmed: skills/kiss-harness/SKILL.md:78, skills/kiss-harness/templates/implementer.md:3, skills/kiss-harness/templates/reviewer.md:5) |
| `decisions.md` | Controller; `proof.py` for its own lines | Implementer, reviewer, `metrics.py` | (confirmed: skills/kiss-harness/SKILL.md:212-214, skills/kiss-harness/scripts/proof.py:59-72, skills/kiss-harness/scripts/metrics.py:634-639) |
| `tickets.json` | Controller; the implementer changes only `passes` | Implementer, reviewer, `tickets.py`, `briefs.py`, `prompt.py` | (confirmed: skills/kiss-harness/SKILL.md:79-80, skills/kiss-harness/templates/implementer.md:1, 11, skills/kiss-harness/templates/reviewer.md:5, skills/kiss-harness/scripts/tickets.py:42-44, skills/kiss-harness/scripts/briefs.py:90, skills/kiss-harness/scripts/prompt.py:90-91) |
| `tickets.orig.json` | `tickets.py freeze` | `tickets.py check`, which refuses any other change | (confirmed: skills/kiss-harness/scripts/tickets.py:413-425) |
| `issues/<ID>.md` | `tickets.py render` | `briefs.py` | (confirmed: skills/kiss-harness/scripts/tickets.py:172-182, skills/kiss-harness/scripts/briefs.py:98) |
| `briefs/`: a brief and a CodeGraph seed per ticket | `briefs.py`, by hand: no step of a run starts it | Who started it | (confirmed: skills/kiss-harness/scripts/briefs.py:95-120) |
| `run.json` | `prompt.py`: start, wait, budget | `prompt.py`, `tickets.py`, `proof.py`, `metrics.py` | (confirmed: skills/kiss-harness/scripts/prompt.py:191-241, skills/kiss-harness/scripts/tickets.py:440, skills/kiss-harness/scripts/proof.py:264-265, skills/kiss-harness/scripts/metrics.py:629-631) |
| `progress.md` | Controller for line 1, then the implementer after each ticket | Controller, reviewer, a new agent after a handoff | (confirmed: skills/kiss-harness/SKILL.md:98-99, 113-115, skills/kiss-harness/templates/implementer.md:11, skills/kiss-harness/templates/reviewer.md:5) |
| `review-<n>.md`, and `review-<n>b.md` for a second reviewer | The reviewer's last message, saved by `metrics.py --last` | `prompt.py severity` | (confirmed: skills/kiss-harness/SKILL.md:149-152, skills/kiss-harness/scripts/prompt.py:62, 304-311) |
| `sort-<n>.json` | Controller | Controller, for the fix list | (confirmed: skills/kiss-harness/SKILL.md:165-170) |
| `fix-<n>.md` | Controller | `prompt.py fix`, for the implementer | (confirmed: skills/kiss-harness/SKILL.md:169-173, skills/kiss-harness/scripts/prompt.py:62) |
| `answer-<n>.md` | The implementer's last message, saved the same way | `prompt.py recheck`, for the reviewer | (confirmed: skills/kiss-harness/SKILL.md:175-178, skills/kiss-harness/scripts/prompt.py:62) |
| `calls.jsonl`, and a line in `metrics.md` beside R | `metrics.py --record` | `metrics.py`, and `guard.py unrecorded` of kiss-dream | (confirmed: skills/kiss-harness/scripts/metrics.py:695-719, skills/kiss-dream/scripts/guard.py:162-164) |

On Claude Code a script saves the long answers, so they never pass through the controller's context (confirmed: skills/kiss-harness/SKILL.md:150-152).

## Which script calls which

Python gets `-I`, which leaves the script's folder off the import path. So each script that imports a neighbour adds
its own folder first (confirmed: skills/kiss-housekeeping/scripts/inventory.py:14-15, skills/kiss-harness/scripts/briefs.py:14-15).
The scripts import only Python's standard library and each other (inferred: the import lines of all 17 Python files).

| Script | Uses these KISS scripts | For | Evidence |
|---|---|---|---|
| `cgcallers.py` | none | It is the base of the group. | (confirmed: skills/kiss-harness/scripts/cgcallers.py:29-42) |
| `briefs.py` | `cgcallers.py` | The check that W has an index of its own | (confirmed: skills/kiss-harness/scripts/briefs.py:15, 91-92) |
| `tickets.py` | `briefs.py`, `prompt.py` | The symbol lookup; the clock and the budget | (confirmed: skills/kiss-harness/scripts/tickets.py:29-30, 104-110, 445-450) |
| `prompt.py` | `tickets.py`, only in a handoff | The open tickets and the continue text. It imports late, because `tickets.py` imports it. | (confirmed: skills/kiss-harness/scripts/prompt.py:281-291) |
| `callcheck.py` | `cgcallers.py`, `tickets.py` | One caller pass for the whole diff; the list of code file types | (confirmed: skills/kiss-harness/scripts/callcheck.py:29-30, 188-195) |
| `metrics.py` | `briefs.py`, `prompt.py`, `proof.py` | The index lookup; the clock and the budget; the proof lines | (confirmed: skills/kiss-harness/scripts/metrics.py:43-45, 420-426, 648-650, 680) |
| `metrics.py` | `rules/feedback.py`, by its path | The feedback step, printed after a record | (confirmed: skills/kiss-harness/scripts/metrics.py:718, 722-728) |
| `proof.py` | none; `metrics.py` only in its selftest | It stands alone. | (confirmed: skills/kiss-harness/scripts/proof.py:29, 332-347) |
| `rules/feedback.py` | `prompt.py`, by its path | The KISS version | (confirmed: rules/feedback.py:15-17, 24) |
| `inventory.py` | `check_docs.py` | The shared page reader | (confirmed: skills/kiss-housekeeping/scripts/inventory.py:15, 21-29) |
| `move_docs.py` | `check_docs.py`, `inventory.py` | The shared page reader; the list of text files | (confirmed: skills/kiss-housekeeping/scripts/move_docs.py:22-23) |
| `doctor.py` | none. It reads the skill tables and `rules/codegraph.md` as text. | The list of skills and rules to check | (confirmed: skills/kiss-doctor/scripts/doctor.py:23, 36-49) |
| `cite.py`, `rank.py`, `check_memory.py` | none | Each one stands alone. | (confirmed: skills/kiss-docs/scripts/cite.py:16, skills/kiss-code-clean/scripts/rank.py:12, skills/kiss-dream/scripts/check_memory.py:14) |
| `guard.py`, `check_update.py` | none | Each one stands alone. | (confirmed: skills/kiss-dream/scripts/guard.py:20, .claude/skills/kiss-check-update/scripts/check_update.py:17) |

Each fact has one owner script, and the others import it. The comments beside the imports say so (confirmed: skills/kiss-harness/scripts/metrics.py:43-45, skills/kiss-harness/scripts/callcheck.py:29-30).

## The kiss-mini mod

```mermaid
flowchart LR
  S["Sender session"] -->|"task entry"| L[("Ledger in the plugin store")]
  S -->|"wake message"| H["Background host session"]
  H <-->|"claim, state"| L
  H -->|"brief and spawn"| K["Worker subagent"]
  H -->|"git worktree add"| T[("Worktree mini-id")]
  K -->|"commit on mini/id"| T
  K -->|"report"| H
  H -->|"report.md"| F[("Task folder")]
  H -->|"one message"| S
  P["Pane: the owner's press"] -->|"merge, push, draft PR, discard"| T
```

Figure: a session only records a task and wakes the host; the host runs the worker, and only a press in the pane delivers the branch.

| Part | What it does | Evidence |
|---|---|---|
| Sender session | Any session with the mod. `/kiss-mini` or the tool `mcp__kiss__handoff` saves a task and wakes the host. | (confirmed: mods/kiss-mini/register.tsx:1089-1123, 1129-1154) |
| Host | One background Claude Code session with `KISS_MINI_HOST=1`. A sender starts it when no live host answers, in the main checkout. | (confirmed: mods/kiss-mini/register.tsx:859-874) |
| Host, in code | It takes each message in code and drops each prompt that the person did not type, so its own model does no work. | (confirmed: mods/kiss-mini/register.tsx:1211-1231, 1289-1292) |
| Host, by the clock | Each minute it writes its beat, removes old tasks, and checks the watches and the merged branches. | (confirmed: mods/kiss-mini/register.tsx:1071-1079, 688-749) |
| Workers | The host claims a task, makes its worktree and its CodeGraph seed, and starts `kiss:kiss-worker`. It runs at most 3 harness code tasks and 1 owner code task at once. | (confirmed: mods/kiss-mini/register.tsx:25-26, 785-841) |
| Guards | Hooks on each tool call of a worker. They deny a git write or a file-tool write outside its worktree, a push, a merge and a pull request; for a question, each git command that does not read. | (confirmed: mods/kiss-mini/register.tsx:1168-1181, 1257-1287) |
| The store | `$.store`, which every session on the machine shares: one key per task, one for the host, one beat per host. | (confirmed: mods/kiss-mini/register.tsx:1-14, 37-40) |
| Worktree | `<main checkout>/.kiss/worktrees/mini-<id>` on the branch `mini/<id>`. It is in the main checkout, so a restart keeps it. | (confirmed: mods/kiss-mini/register.tsx:58-63, 1117, 815-822) |
| Task folder | `<main checkout>/.kiss/mini/<id>/`, for the seed and the whole report. | (confirmed: mods/kiss-mini/register.tsx:812-814, 410, 609-610) |
| Report | The worker's last message is its report. The host saves it and sets the task's state. A hand-off with `return: true` gets it back as one message. | (confirmed: mods/kiss-mini/register.tsx:1247-1257, 603-610, 650-655) |
| Band and pane | The band shows the counts. The pane shows the tasks, the answer box and the delivery buttons. | (confirmed: mods/kiss-mini/register.tsx:1294-1342, 1344-1363) |
| Delivery | A press merges, pushes, opens a draft pull request or discards. No message or tool can do it. A harness task offers only Discard, because the harness merges its own tasks. | (confirmed: mods/kiss-mini/register.tsx:892, 897-914, 967-988) |

- The guards do not see every write: a Bash command other than git, such as `sed -i`, passes (confirmed: mods/kiss-mini/register.tsx:1176-1178, 1262-1265).
- A watch needs no model: the host runs `gh` or the test command itself (confirmed: mods/kiss-mini/register.tsx:500-517).
- When a host's beat is 3 minutes old, the live host takes its watches and its ready tasks, and fails its other open tasks (confirmed: mods/kiss-mini/register.tsx:90, 751-771).
- With no mod (Codex, Gemini CLI, Antigravity), the session does the same steps by hand from the skill text (confirmed: skills/kiss-mini/SKILL.md:14-24, 53-78).

Side work goes to the host, so it takes no context from the controller or the implementer (confirmed: skills/kiss-harness/references/side-tasks.md:3-5).
The host is a session of its own, so a task outlives the folder of the session that sent it (inferred: mods/kiss-mini/register.tsx:869-872).

## The outside tools

| Tool | Where KISS calls it | For | Evidence |
|---|---|---|---|
| CodeGraph | `briefs.py`, `cgcallers.py`, `metrics.py` | The seeds, the callers, the CodeGraph share | (confirmed: skills/kiss-harness/scripts/briefs.py:31-41, 57-85, skills/kiss-harness/scripts/cgcallers.py:396-405, 439, skills/kiss-harness/scripts/metrics.py:420) |
| CodeGraph | The mod | The index of a worker's worktree and its seed | (confirmed: mods/kiss-mini/register.tsx:392-412) |
| CodeGraph | The implementer, by the CodeGraph rule its agent loads; the reviewer, by its prompt | To read code before an edit and to check callers | (confirmed: rules/codegraph.md:18-20, skills/kiss-harness/templates/reviewer.md:7) |
| git | The controller, by the skill text | The worktree, the checks at each stop, the merge | (confirmed: skills/kiss-harness/SKILL.md:96-97, 113-114, skills/kiss-harness/references/close.md:47-57) |
| git | `callcheck.py`, `proof.py`, `cite.py`, `check_docs.py`, the mod | Diffs, commits, file lists, worktrees | (confirmed: skills/kiss-harness/scripts/callcheck.py:66-71, skills/kiss-harness/scripts/proof.py:123-125, skills/kiss-docs/scripts/cite.py:45-48, skills/kiss-housekeeping/scripts/check_docs.py:50-55, mods/kiss-mini/register.tsx:816) |
| gh | `proof.py`, the mod, `check_update.py` | The real owner of a repo; a watch and a draft pull request; the newest releases | (confirmed: skills/kiss-harness/scripts/proof.py:113-117, mods/kiss-mini/register.tsx:508-510, 985-987, .claude/skills/kiss-check-update/scripts/check_update.py:56-65) |
| The project's own CI command | `proof.py` | The full test of one commit. The command pushes; KISS writes no CI workflow. | (confirmed: skills/kiss-harness/scripts/proof.py:210-243, skills/kiss-harness/references/remote-proof.md:6-9) |
| `claude` | The mod, `doctor.py`, `check_update.py` | To start the host; to list the plugins; to validate and test the plugin | (confirmed: mods/kiss-mini/register.tsx:851, 872, skills/kiss-doctor/scripts/doctor.py:103, .claude/skills/kiss-check-update/scripts/check_update.py:74-81) |
| Language servers | `cgcallers.py`, when one is on the `PATH` | References that CodeGraph did not list | (confirmed: skills/kiss-harness/scripts/cgcallers.py:18-21, 46-48) |
| ponytail | The ticket cut, the implementer, the reviewer and the close of a run | The smallest change, the risk review, the list of shortcuts | (confirmed: skills/kiss-harness/SKILL.md:27-29) |
| ponytail | kiss-code-clean, kiss-system-design, a code worker of kiss-mini | The audit and the debt list; the cut of a design; the smallest change | (confirmed: skills/kiss-code-clean/SKILL.md:23-24, skills/kiss-system-design/SKILL.md:64-66, skills/kiss-mini/SKILL.md:30) |
| Matt Pocock's skills | kiss-harness | Questions, words of the domain, interfaces, prototypes, research, a pull request body | (confirmed: skills/kiss-harness/SKILL.md:21-26) |
| Matt Pocock's skills | kiss-mini, kiss-code-clean, kiss-housekeeping, kiss-system-design | The worker's skills, the architecture step, the agent file, the design decisions | (confirmed: skills/kiss-mini/SKILL.md:31-34, skills/kiss-code-clean/SKILL.md:25, skills/kiss-housekeeping/SKILL.md:22, skills/kiss-system-design/SKILL.md:25-26, 42-51) |
| kami, diagram-design | kiss-docs, only for a PDF | The page and its figures | (confirmed: skills/kiss-docs/SKILL.md:49-54) |
| agentmemory | kiss-dream, only when it answers | To tidy the stored memories | (confirmed: skills/kiss-dream/SKILL.md:49-53) |

KISS calls these skills and does not copy them. Each skill table names what a step does when the skill is not there
(confirmed: skills/kiss-harness/SKILL.md:17-32, skills/kiss-mini/SKILL.md:26-37). Five reference files adapt rules of Matt
Pocock's skills, with his license (confirmed: THIRD_PARTY_NOTICES.md:1-12).

## The code map

Every Python script here has a `--selftest` (inferred: a search finds that word in all 17 files).
[How to run the tests](docs/operations/run-the-tests.md) has the commands.

| Path | What it holds | Evidence |
|---|---|---|
| `.claude-plugin/` | The Claude Code manifest, its marketplace file and an icon | (confirmed: .claude-plugin/plugin.json:1-32, .claude-plugin/marketplace.json:1-18) |
| `.codex-plugin/` | The Codex manifest | (confirmed: .codex-plugin/plugin.json:1-40) |
| `.agents/plugins/` | The Codex marketplace file | (confirmed: .agents/plugins/marketplace.json:1-17) |
| `.antigravity-plugin/` | The Antigravity manifest | (confirmed: .antigravity-plugin/plugin.json:1-26) |
| `gemini-extension.json` | The Gemini CLI manifest | (confirmed: gemini-extension.json:1-5) |
| `assets/` | The two SVG icons that the Codex and Antigravity manifests name | (confirmed: .codex-plugin/plugin.json:36-37, .antigravity-plugin/plugin.json:21) |
| `claude-agents/` | The three named subagents | (confirmed: .claude-plugin/plugin.json:23-27) |
| `rules/` | `codegraph.md`, the CodeGraph rule; `feedback.md`, the feedback rule | (confirmed: rules/codegraph.md:1, rules/feedback.md:1-4) |
| `rules/feedback.py` | Prints a skill's feedback step, only when the mode is on | (confirmed: rules/feedback.py:1-10) |
| `mods/kiss-mini/` | The mod's `hooks.json`, its types, its TypeScript config, its four test files and their shared helpers | (confirmed: mods/kiss-mini/hooks.json:1-4, mods/kiss-mini/types.d.ts:5-6, mods/kiss-mini/world.tsx:1-3) |
| `mods/kiss-mini/register.tsx` | The whole mod: ledger, host, workers, guards, pane and band | (confirmed: mods/kiss-mini/register.tsx:1-2, 1040) |
| `skills/kiss-harness/` | `SKILL.md`: the flow of a run | (confirmed: skills/kiss-harness/SKILL.md:53-196) |
| `skills/kiss-harness/references/` | The parts read at their step: agents, clock, close, remote proof, look back, side tasks, spec and tickets, traps | (confirmed: skills/kiss-harness/SKILL.md:14-15, 83, 134, 196, 201, 205, 239, skills/kiss-harness/references/close.md:23) |
| `skills/kiss-harness/templates/` | The prompts (implementer, reviewer, severity, fix, recheck), the spec and the facts file | (confirmed: skills/kiss-harness/scripts/prompt.py:46-48, skills/kiss-harness/SKILL.md:40, 78) |
| `skills/kiss-harness/scripts/tickets.py` | Checks, freezes and renders the tickets, and writes the continue message | (confirmed: skills/kiss-harness/scripts/tickets.py:1-25) |
| `skills/kiss-harness/scripts/prompt.py` | Fills each prompt, and keeps the run's values, clock and budget | (confirmed: skills/kiss-harness/scripts/prompt.py:1-37) |
| `skills/kiss-harness/scripts/briefs.py` | Writes a brief and a CodeGraph seed for a ticket; no step of a run starts it | (confirmed: skills/kiss-harness/scripts/briefs.py:1-11) |
| `skills/kiss-harness/scripts/cgcallers.py` | Lists who calls a name: CodeGraph, a word search and a language server | (confirmed: skills/kiss-harness/scripts/cgcallers.py:1-28) |
| `skills/kiss-harness/scripts/callcheck.py` | Runs cgcallers on each function that a diff removes, renames or gives a new signature | (confirmed: skills/kiss-harness/scripts/callcheck.py:1-18) |
| `skills/kiss-harness/scripts/proof.py` | Runs the project's CI command for one commit and records its result | (confirmed: skills/kiss-harness/scripts/proof.py:1-28) |
| `skills/kiss-harness/scripts/metrics.py` | Counts tokens and calls from Claude Code's transcripts, and records the metrics line | (confirmed: skills/kiss-harness/scripts/metrics.py:1-39) |
| `skills/kiss-mini/` | `SKILL.md`: a side task with no mod. `references/handoff.md`: the brief, the report and the worker's rules | (confirmed: skills/kiss-mini/SKILL.md:8-24, skills/kiss-mini/references/handoff.md:1-9) |
| `skills/kiss-system-design/` | `SKILL.md`: from an idea to a run plan. `references/map.md`: the decision map | (confirmed: skills/kiss-system-design/SKILL.md:8-12, skills/kiss-system-design/references/map.md:1-4) |
| `skills/kiss-docs/` | `SKILL.md`: the document jobs | (confirmed: skills/kiss-docs/SKILL.md:15-24) |
| `skills/kiss-docs/references/` | Back-fill, the PDF build and the look of its figures | (confirmed: skills/kiss-docs/SKILL.md:126-135) |
| `skills/kiss-docs/templates/` | The brief, the FSD and the design doc | (confirmed: skills/kiss-docs/SKILL.md:63, 100, 115) |
| `skills/kiss-docs/scripts/cite.py` | Checks that each cited line exists at the page's commit | (confirmed: skills/kiss-docs/scripts/cite.py:1-15) |
| `skills/kiss-housekeeping/` | `SKILL.md`: the docs clean-up. Beside it: the standard, the moves and the routing test | (confirmed: skills/kiss-housekeeping/SKILL.md:7-16, 75, 93) |
| `skills/kiss-housekeeping/scripts/check_docs.py` | The docs gate. A project runs its own copy. | (confirmed: skills/kiss-housekeeping/scripts/check_docs.py:1-10) |
| `skills/kiss-housekeeping/scripts/inventory.py` | Lists each Markdown file with its kind, links and users | (confirmed: skills/kiss-housekeeping/scripts/inventory.py:1-11) |
| `skills/kiss-housekeeping/scripts/move_docs.py` | Moves pages and repairs the links to them | (confirmed: skills/kiss-housekeeping/scripts/move_docs.py:1-18) |
| `skills/kiss-code-clean/` | `SKILL.md`: the clean-up list. `references/architecture.md`: how to find a module to deepen | (confirmed: skills/kiss-code-clean/SKILL.md:8-17, 46-49) |
| `skills/kiss-code-clean/scripts/rank.py` | Sorts the clean-up candidates and writes the list | (confirmed: skills/kiss-code-clean/scripts/rank.py:1-11) |
| `skills/kiss-dream/` | `SKILL.md`: the memory clean-up | (confirmed: skills/kiss-dream/SKILL.md:7-10) |
| `skills/kiss-dream/scripts/guard.py` | The only way a run changes a memory folder: it checks for another writer first | (confirmed: skills/kiss-dream/scripts/guard.py:1-19) |
| `skills/kiss-dream/scripts/check_memory.py` | The memory gate: checks the notes and their index | (confirmed: skills/kiss-dream/scripts/check_memory.py:1-13) |
| `skills/kiss-doctor/` | `SKILL.md`: the device check and the setup | (confirmed: skills/kiss-doctor/SKILL.md:8-20) |
| `skills/kiss-doctor/scripts/doctor.py` | Runs the checks and holds the table of install commands | (confirmed: skills/kiss-doctor/scripts/doctor.py:1-22, 548-554) |
| `.claude/skills/kiss-check-update/` | `SKILL.md`: how the owner follows the sources. `upstream.json`: the recorded versions | (confirmed: .claude/skills/kiss-check-update/SKILL.md:8-13) |
| `.claude/skills/kiss-check-update/scripts/check_update.py` | Compares that record with the newest versions | (confirmed: .claude/skills/kiss-check-update/scripts/check_update.py:1-16) |
| `tools/check_docs.py` | This repo's own copy of the docs gate, with its `CONFIG` | (confirmed: tools/check_docs.py:1-42) |
| `tools/leak_scan.py` | Reads each new commit for private words before a push | (confirmed: tools/leak_scan.py:1-15) |
| `.claude/skills/kiss-benchmark/` | `SKILL.md`: how the owner measures a model or a change of KISS | (confirmed: .claude/skills/kiss-benchmark/SKILL.md:1-18) |
| `bench/` | The benchmark: tasks with hidden checks, the forms of KISS it compares, its scripts and its public results | (confirmed: bench/bench.py:1-19) |
| `.github/ISSUE_TEMPLATE/` | The issue form for a feedback block | (confirmed: .github/ISSUE_TEMPLATE/kiss-feedback.md:1-6) |
| `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` | Apache 2.0, the author credit, and Matt Pocock's MIT license | (confirmed: LICENSE:2-3, NOTICE:1-8, THIRD_PARTY_NOTICES.md:1-14) |
| `docs/`, `SPEC.md`, `OWNERS.md` | The pages that the top of this page links | (confirmed: docs/README.md:9-27) |

Claude Code writes a `tsconfig.json` in the root when it loads the plugin from a checkout. Git ignores it (confirmed: .gitignore:11-12).

## Open questions

- Which path does Antigravity load the skills from? Its manifest names none (not confirmed: no line of the repo shows it).
- What uses `.claude-plugin/icon.png`? No manifest names it (not confirmed: a search of the JSON, Markdown and Python files found no use).
