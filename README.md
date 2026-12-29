<p align="center"><img src="assets/kiss-icon.svg" alt="KISS: keep it simple stupid" width="320"></p>

# KISS: Keep It Simple Stupid Workflow harness

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

A plugin for **Claude Code, Codex, Gemini CLI and Antigravity**. It takes a task from your first words to a tested merge, with
as few agents as the work needs. You decide; the agents build, review and fix.

[Install](#install-kiss) · [KISS 4 against KISS 3](#kiss-4-against-kiss-3) · [The workflow](#the-workflow-from-left-to-right) ·
[The skills](#the-skills) · [Tools you need](#tools-you-need) · [All the docs](docs/README.md)

## Install KISS

**Claude Code**

```bash
claude plugin marketplace add DietrichGebert/ponytail
claude plugin marketplace add https://github.com/mattpocock/skills.git
claude plugin marketplace add Rex57/KISS
claude plugin install kiss@kiss
```

The first two lines let the KISS install also install ponytail and Matt Pocock's skills. KISS installs without
them: then its install line names both as "left out". After `claude plugin uninstall kiss@kiss`,
`claude plugin prune` removes the ones the KISS install added; a plugin you installed yourself stays.

**Codex** (the CLI; the IDE extension has no plugins)

```bash
codex plugin marketplace add Rex57/KISS
codex plugin add kiss@kiss
```

Then start a new session.

**Gemini CLI**

```bash
gemini extensions install https://github.com/Rex57/KISS
```

**Antigravity**

```bash
agy plugin install https://github.com/Rex57/KISS
```

Or from a local clone: `agy plugin install ./KISS`.

**Then, after the first install and after each KISS update, run `kiss-doctor setup`** (Claude Code:
`/kiss:kiss-doctor setup`; Codex: `$kiss:kiss-doctor setup`; Gemini CLI: say "kiss doctor setup"; Antigravity:
`/kiss-doctor setup`). A new version can call a new skill or tool: setup shows what this agent lacks (repeat it for each agent you use) and installs only
what you approve (see "Tools you need").

Each agent reads the same `skills/` folder. The manifests are `.claude-plugin/` (Claude Code),
`.codex-plugin/` and `.agents/plugins/marketplace.json` (Codex), `gemini-extension.json` (Gemini CLI) and
`.antigravity-plugin/` (Antigravity).

## KISS 4 against KISS 3

In the benchmark, KISS 4 builds a ticket in **56% less time**, for **69% less cost**, and passes the same checks. The agents
read 12% less skill text, and the slow scripts take 63% to 95% less time.

### The board: what is new, reworked and updated

| Status | Part | KISS 3 | KISS 4 |
|---|---|---|---|
| **New** | Split agents | One implementer builds every ticket | One or two implementers. A script reads which ticket needs which, and which files they share. It plans a second implementer only when that saves 20% or more of the build. You see the plan before the build, and you can always choose one |
| **New** | A final review of the whole | One review at the end | With two implementers, each one's work has its own reviewer. Then your strongest model checks the merged product: what both touched, each fix, and each line that only a reviewer can check |
| **New** | A queue for heavy tests | The agents of one run waited for a message from your main session | One queue for all runs on your computer. A second heavy test starts only when the free memory and the processor have room for it; else it waits, and the agents go on with other work |
| **New** | A benchmark | Not in the repo | [bench/](bench/README.md) gives an agent a real KISS ticket and grades the result with checks that the agent never sees |
| **Major rework** | The implementer's prompt | A list of steps | The goal and the limits, in less than half of the text |
| **Major rework** | The model for each job | Your strongest model builds every ticket | The next model below it builds a run with no risky ticket. A risky ticket still gets your strongest model, and its run ends with two reviewers on two models |
| **Major rework** | The reviewer | It looked up every caller itself, and no rule told it to work during a wait | It starts the product first and reads the code while the product starts. Its copy of the code has its own CodeGraph index and the list of callers. It does each action that changes data twice |
| **Major rework** | The slow scripts | 2.7 to 51 seconds | 1 to 15 seconds, with the same answers ([the scripts](#the-scripts-speed-wait-and-answers)) |
| **Updated** | The text of all eight skills | Steps and second copies of rules | 12% shorter; the guards stay ([the skills](#the-skills-less-text-in-the-agents-context)) |
| **Updated** | Tests on your CI | Offered at the first setup of a project | Offered once per project, before the build and never in the middle, when your full test is slow and your repo has a CI workflow |
| **Updated** | CodeGraph | Asked first, for every question | Asked about code that the agent does not know yet. The check of every caller before a delete or a rename stays |
| **Updated** | A long run | A new implementer after every second turn, which read the code again | On Claude Code, the same implementer goes on until its context is near the limit |
| **Updated** | The files of a run | One fact could stand in several files | Each fact stands in one file, so no second copy goes wrong |
| **The same** | A second read of the same lines | Allowed | Allowed: it protects against a wrong edit, and it costs little |
| **Removed** | `briefs.py` | Collected code for each ticket | Agents with it read no less code |

**What the rework gave.** The smaller model brings most of the lower cost. The slim prompt brings most of the time: with the same
Sonnet model, a ticket went from 11.3 to 3.6 minutes. Opus gained little time.

**Before you upgrade from KISS 3,** know the three things that act differently:

1. A smaller model builds the normal tickets. To keep the old way, name your strongest model for the implementer on the
   `Models:` line of `.kiss/project.md`.
2. `prompt.py start` refuses `SMOKE=`. This matters only when a script of your own gives it.
3. An open run does not move to version 4. Finish it with version 3, and start version 4 in a new session.

### Time and cost: the benchmark now, a real job soon

The same three tickets, nine runs of KISS 3 and six runs of the final KISS 4:

| The build of one ticket | KISS 3 with Opus 5.5 | KISS 4 with Sonnet 5.6 | Change |
|---|---|---|---|
| Ticket checks passed | 100% | 100% | the same |
| Edge cases passed | 71% | 85% | 14 points more |
| Time (six pairs that ran side by side, see below) | 8.6 min | 3.8 min | **56% less** |
| Cost at API prices | $1.86 | $0.58 | **69% less** |

**A real job is not timed yet: that test comes soon.** What we expect from it is an estimate. A replay of the records of 54 past
runs says that 25 of them would get a second implementer. Build and review together would then take 27% to 42% less time, for
about 6% more cost.

**The final prompt.** The time against KISS 3 was measured before the split agents and the queue made the implementer's prompt
longer. So we ran the prompt before that change and the final one side by side, in six pairs: 3.6 and 3.2 minutes, $0.61 and
$0.58, with the same ticket checks. That is no clear difference; six pairs can find only a large one.

**What the numbers do not say.** They cover the build of single tickets in this repo, not a whole run, and no run had two
implementers. The benchmark measured the model and the implementer's prompt. The other shorter texts and the three habits were
checked for lost rules, not timed. The better edge cases come from the newer models: KISS 3 with Opus 5.6 passed 86% too. Six of the nine KISS 3
runs used 3.1.1, and three used 3.1.0, which has the same implementer prompt. Against a plain request to the same model,
KISS 4 writes 30% less product code; cost and edge cases show no clear difference. What KISS adds to a plain request is the
rest of the run: your decisions, a review in the running product, the fix rounds and your merge. All results, also the
ones where KISS loses: [bench/report/result.md](bench/report/result.md).

### The skills: less text in the agent's context

A skill is text that the agent reads, so each line of it fills the context. The text in characters, with the pages and
templates of each skill:

| Skill | KISS 3 | KISS 4 | Shorter by |
|---|---|---|---|
| `kiss-doctor` | 6,822 | 4,180 | **39%** |
| `kiss-mini` | 18,663 | 14,932 | **20%** |
| `kiss-housekeeping` | 36,794 | 30,828 | **16%** |
| `kiss-code-clean` | 8,969 | 7,538 | **16%** |
| `kiss-dream` | 11,027 | 9,678 | **12%** |
| `kiss-system-design` | 11,026 | 9,756 | **12%** |
| `kiss-harness` | 86,255 | 79,193 | **8%** |
| `kiss-docs` | 28,060 | 26,035 | **7%** |
| **All eight** | **207,616** | **182,140** | **12%** |

Inside `kiss-harness`, the implementer's prompt went from 8,260 to 3,960 characters, 52% less. The rules for two implementers
and the queue are new text: without them, `kiss-harness` is 18% shorter. Steps that a strong model
takes by itself are gone, and so are second copies of a rule that a script holds. The guards on your data, your secrets and
your yes stay. A second agent compared each old text with the new one, and the rules it found missing went back in.

### The scripts: speed, wait and answers

**KISS has 16 scripts**, all in Python with the standard library only. KISS 3 had 16 too: `briefs.py` is gone and `heavy.py` is
new. The agent runs a script and reads only its answer, so the length of a script costs no context. Three things count: how
fast it is, who waits for it, and whether its answer is right. Both versions ran with the same command on the same input:

| Script | What it does | KISS 3 | KISS 4 | Who waits for it | The answers of both versions |
|---|---|---|---|---|---|
| `callcheck.py` | Checks the callers of each changed function | 34 s | 4 s, **88% less** | The implementer, once at each stop | The same for 7 of 8 sets of commits. On the largest one, the deep search of KISS 3 ran out of time (127 s in all); KISS 4 finished in 12 s and lost no call |
| `cgcallers.py` | Lists every caller of one name, before a delete or a rename | 32 s | 2 s, **95% less** | The agent that asks | The same for 76 names (1,367 lines) |
| `cite.py` | Checks that each cited line of a docs page exists | 20 s | 2 s, **90% less** | Your main session, at the close or in a docs job | The same for 1,800 citations; both found all 397 planted faults |
| `metrics.py` | Counts the time and tokens of a run | 51 s | 15 s, **71% less** | Your main session, once at the close | The same for 4 past runs |
| `metrics.py --context` | Shows which agent is near its context limit | 2.7 s | 1.0 s, **63% less** | One agent, before each new message to it | The same for 4 past runs |
| `heavy.py` | The queue for heavy tests | not there | under 0.1 s for each test | Only a test that has no room; its agent can go on with other work | New: 12 copies of its own test at the same time, three times, no failure |
| `proof.py` | Runs the tests on your CI service | your CI's time | your CI's time | Nobody: it runs beside the work, until the close | Its own test |
| `tickets.py` | Checks the tickets, plans one or two implementers, and gives each one its next tickets | under 0.1 s | under 0.1 s | No wait that you notice | Its own test |
| `prompt.py` | Fills the prompt of each agent and keeps the clock of the run | under 0.1 s | under 0.1 s | No wait that you notice | Its own test |
| `feedback.py` | Prints the feedback step when the feedback mode is on | under 0.1 s | under 0.1 s | No wait that you notice | Its own test |
| `doctor.py` | Checks a device for a run | 3.9 s | 3.9 s | You: only you start it | Its own test |
| `inventory.py` | Lists every docs page with its links | 0.5 s | 0.5 s | No wait that you notice | The code did not change |
| `move_docs.py` | Moves docs pages and repairs the links to them | 0.2 s | 0.2 s | No wait that you notice | The code did not change |
| `check_docs.py` | The docs gate: finds broken links, old names and pages that no page links | 0.1 s | 0.1 s | No wait that you notice | The code did not change |
| `rank.py` | Sorts the list of code to clean up | 0.1 s | 0.1 s | No wait that you notice | The code did not change |
| `check_memory.py` | Checks the memory notes and their index | under 0.1 s | under 0.1 s | No wait that you notice | The code did not change |
| `guard.py` | Protects the memory notes when another program writes them at the same time | under 0.1 s | under 0.1 s | No wait that you notice | The code did not change |
| `briefs.py` | Collected code for each ticket | 1.6 s | removed | Nobody | Agents with it read no less code |

`callcheck.py` and `cgcallers.py` gain only on JavaScript and TypeScript names; with Python names they took 2 to 3 seconds
before too, and they still do. The two, and `cite.py`, were timed on this repo; `metrics.py` and the docs scripts on a
project with 259 indexed code files and 1.3 GB of session logs. Each script has its own test, and all of them run before a
release. The other scripts of this repo (its tests, the leak scan, the benchmark, the update check) are for people who work
on KISS; a run never uses them.

## The workflow, from left to right

A red box waits for you.

### From an idea to your product

```mermaid
flowchart LR
    idea(["Your idea"]) -- "big" --> design["<b>kiss-system-design</b><br/>plans the runs"]
    idea -- "one feature" --> harness["<b>kiss-harness</b><br/>builds, reviews, fixes"]
    idea -- "small" --> mini["<b>kiss-mini</b><br/>a background worker"]
    design -- "run by run" --> harness
    harness --> product(["Your product"])
    mini --> product
    product --> docs["<b>kiss-docs</b><br/><b>kiss-housekeeping</b><br/>keep the docs true"]
    product --> code["<b>kiss-code-clean</b><br/>finds code to clean up"]
    product --> memory["<b>kiss-dream</b><br/>tidies the memory"]
    code ~~~ r1[" "] ~~~ r2[" "]
    classDef empty fill:none,stroke:none
    class r1,r2 empty
```

Figure: the size of your idea picks the skill that builds it; the other skills keep the product, its docs and the agent's memory
in order. `kiss-doctor` checks your computer before the first run.

### kiss-harness: one feature

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 25, "rankSpacing": 28}}}%%
flowchart LR
    task(["Your<br/>task"]) --> grill["<b>Grill</b><br/>questions<br/>to you"]
    grill --> tickets["<b>Spec and<br/>tickets</b>"]
    tickets --> go["<b>Your<br/>yes</b>"]
    go --> build["<b>Build</b><br/>1 or 2<br/>implementers"]
    build --> review["<b>Review</b><br/>in the running<br/>product"]
    review -- "faults" --> fix["<b>Fix</b>"]
    fix --> review
    review -- "clean" --> check["<b>Full<br/>check</b>"]
    check --> yes["<b>Your<br/>yes</b>"]
    yes --> merged(["<b>Merge</b>"])
    merged ~~~ r1[" "] ~~~ r2[" "] ~~~ r3[" "]
    classDef empty fill:none,stroke:none
    class r1,r2,r3 empty
    classDef gate fill:#E3202A,stroke:#E3202A,color:#ffffff
    class go,yes gate
```

Figure: you answer the questions and say yes twice; between the two, the agents build, review and fix.

- **One implementer** subagent builds the tickets one at a time, or **two** work at the same time when the tickets do not
  depend on each other.
- **One reviewer** subagent uses the running product (its UI, API or CLI) and reports every issue it finds. With two
  implementers, each one's work has its own reviewer, and then your strongest model checks the whole.
- **The controller** (your main session) asks you, writes the spec and the tickets, and sends each fix back to the **same**
  implementer.

Each ticket has acceptance tests and starts as `passes: false`. Each step in detail: [How a run goes](#how-a-run-goes).

### kiss-system-design: an idea too big for one run

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 25, "rankSpacing": 28}}}%%
flowchart LR
    idea(["Your big<br/>idea"]) --> brief["<b>Brief</b><br/>what, who,<br/>why"]
    brief --> map["<b>Decision<br/>map</b>"]
    map --> decide["<b>One decision<br/>at a time</b><br/>grill, research<br/>or prototype"]
    decide -- "more open" --> map
    decide -- "all closed" --> doc["<b>System<br/>design</b>"]
    doc --> go["<b>Your<br/>yes</b>"]
    go --> plan["<b>Run plan</b>"]
    plan --> runs["<b>kiss-harness</b><br/>run 1, run 2,<br/>run 3 ..."]
    runs ~~~ r1[" "] ~~~ r2[" "] ~~~ r3[" "]
    classDef empty fill:none,stroke:none
    class r1,r2,r3 empty
    classDef gate fill:#E3202A,stroke:#E3202A,color:#ffffff
    class go gate
```

Figure: a big idea becomes a list of harness runs, one decision at a time. You also approve the brief and the run plan.

### The other skills

| Skill | From left to right |
|---|---|
| `kiss-mini` | A small task → a worker on its own branch → its report → **you**: merge, push, draft pull request or discard |
| `kiss-docs` | Your request → a brief → a functional specification → a design doc, each after **your yes** → after the build, the change goes into the specification of the product |
| `kiss-housekeeping` | A list of all pages → a plan → **your yes** → each fact in one place → a docs check in your tests → fresh readers test the result |
| `kiss-code-clean` | Hot spots, bugs, debt and unused code → one ranked list → **your pick** → `kiss-harness` or `kiss-mini` |
| `kiss-dream` | "Tidy up memory" → shorter notes → a second agent looks for lost facts → old files go to the Trash |
| `kiss-doctor` | A check → a numbered plan → **your pick** → the installs → the check again |

## The skills

| Skill | What it does |
|---|---|
| `kiss-harness` | The questions (decisions recorded in `decisions.md`), the spec, the tickets, then one implementer (or two, when the tickets do not depend on each other), a review that uses the product, at most 2 fix rounds per review and 3 per run, a metrics line, and the owner's merge. Its scripts check the tickets, fill the prompts and keep the time budget (the owner's when set, else 10 minutes per ticket, up to 30 for a heavy one, plus 2 hours for reviews and fixes, plus three times the full check time from the facts file). |
| `kiss-doctor` | Checks a device for a run: the CodeGraph rule that each agent loads, the skills KISS calls (installed, enabled, once, callable by the model) and the tools. It reports each problem with its fix. `kiss-doctor setup` shows a numbered plan of what is missing, and KISS installs only on your request, from the official sources, after you see each command. |
| `kiss-mini` | A small side task in a background worker: a code change on its own `mini/<id>` branch, a read-only question, or a watch on a pull request, a CI run or a test command. kiss-harness hands off work outside its tickets to it. On Claude Code a mod answers `/kiss-mini` (`/kiss-mini <task>`, `/kiss-mini --now <task>` to skip the worker's checks, `/kiss-mini ask <question>`, `/kiss-mini watch pr <n>` / `run <id>` / `<test command>`, `/kiss-mini stop <id>`, `/kiss-mini status`, `/kiss-mini` alone opens the pane), a band with the counts, and the delivery buttons (Merge into the base, Push, Draft PR, Discard); only your press delivers. |
| `kiss-housekeeping` | "Clean up the docs": a First run, on your ask, gives each fact one home, sorts pages by kind (living, log, record, history), builds a map, retires stale pages, fixes old names, moves files without breaking code or tests, installs a docs gate in your tests (`tools/check_docs.py`, your own copy) and proves the result with a routing test. It also lists each missing or old document (no FSD, no `OWNERS.md`, an FSD the gate marks old, a change FSD not marked built) and asks you one question for each: fill it in now (by `kiss-docs` back-fill, or the fold of a built change), or name its home on the map ("not written yet"). It never writes an empty page. A One page run writes or restructures one page, such as your agent file ("make our CLAUDE.md better"), also with no gate. After that, each harness close runs its Upkeep when your facts file names the gate. |
| `kiss-system-design` | First version. From a new product idea to a plan of harness runs: a product brief, a decision map (decisions so far, open decisions typed research / prototype / grilling / task, not yet clear, out of scope), one decision at a time with you (research in the background), then a system design document (by the `kiss-docs` design template) and an ordered run plan in your docs, as dated records in `docs/design/`. Its working files stay in the git-ignored `.kiss/design/<name>/`; continue a design by its name. An idea that fits one run goes to `kiss-harness`. |
| `kiss-docs` | The documents of a feature or a product, as Markdown in your docs that people and AI agents read: a brief (PRD), a functional specification (FSD: screens, fields, rules as `REQ-n` with an acceptance check each, a keep list as `KEEP-n`) and a design doc (RFC). A product with no FSD gets a living one in `docs/reference/`; a change to it gets a dated record in `docs/design/` with only the change and the keep list. When the change is merged, `fsd <name>` puts it into the living FSD (the fold). Each figure is Mermaid with a line that says its meaning. `back-fill` writes the FSD and the missing knowledge pages of an existing product from its code: each claim is marked confirmed, inferred or not confirmed, with its `file:line` at a fixed commit, and `scripts/cite.py` checks each citation; decisions, rules and owners are proposals that you confirm. The Markdown page is the source; `pdf <name>` makes a PDF copy in `docs/pdf/<kind>/` with the optional kami and diagram-design. |
| `kiss-code-clean` | "Clean up the code": one ranked list of clean-up candidates for a code base (bugs, risky code with no test, slow paths, code to delete, merge or split, `shortcut:` debt, hot spots from the git history), each with its evidence and a strength, saved in `.kiss/clean/<date>.md`. A delete candidate shows that nothing uses it (CodeGraph and a word search). It changes no code: you pick, and each pick becomes a harness run or a `/kiss-mini` task. |
| `kiss-dream` | "Tidy up memory": on your ask (unlike Claude Code's background auto-dream), merge and cut an agent's file memory for one repo, run a loss check with a second agent, revise agentmemory (if you use it) and move old transcripts to the Trash. "Tidy up memory" or its command starts the whole flow; other words get the plan first. When another consolidation holds the memory folder's lock, it stops, writes no note and asks you to run it again; its report starts with one row per step. A memory gate (`scripts/check_memory.py`) checks the notes and the index, and a recall test (fresh readers answer questions from the old notes, scored found, wrong or not found) proves nothing was lost. |

How to call a skill:

| Agent | Form |
|---|---|
| Claude Code | `/kiss:<skill>`, for example `/kiss:kiss-harness`; for a side task `/kiss-mini <task>` |
| Codex | `$kiss:<skill>`, or pick it in `/skills` |
| Gemini CLI | say it, for example "build … with the KISS harness" (`/skills list` shows the skills) |
| Antigravity | `/<skill>`, for example `/kiss-harness` |

Each skill's words and options are in [docs/reference/commands.md](docs/reference/commands.md).

On every agent you can also just say it: "build <feature> with the KISS harness", "clean up the docs", or "tidy up memory".
`kiss-doctor`, `kiss-code-clean`, `kiss-system-design` and `kiss-docs` start only when you call them. `kiss-docs` takes a word: `brief`, `fsd`, `design`, `all`, `back-fill` or `pdf <name>`; with no word it finds the document from your request, else does `all`.

## Why KISS: proven skills, one daily workflow

KISS does not rebuild what other projects already do well. Matt Pocock's skills, ponytail and CodeGraph are
mature and proven in real work. KISS is the workflow that joins them into one development lifecycle, from the
first idea to the upkeep of a running project:

| Phase | KISS skill | What it brings in |
|---|---|---|
| Design | `kiss-system-design`, then step 1 of `kiss-harness`; `kiss-docs` for the documents people read | `grilling`, `domain-modeling`, `codebase-design`, `prototype`, `research`; kami and diagram-design (optional, for a PDF) |
| Build | `kiss-harness`, with `kiss-mini` for side tasks | `research` (prior art, on your yes), `ponytail`, CodeGraph, `pr`; `tdd` and `diagnosing-bugs` in side tasks |
| Review | the reviewer of `kiss-harness` | `ponytail-review`, CodeGraph callers |
| Clean | `kiss-code-clean`, `kiss-housekeeping` | `ponytail-audit`, `ponytail-debt`, `writing-for-agents`, CodeGraph |
| Maintain | `kiss-dream`, `kiss-doctor`, the docs Upkeep | agentmemory (optional) |

How KISS uses them:

- **Call, do not copy.** KISS calls each skill at the step where it fits. From a skill that only you can start,
  KISS copies the rules alone, with the license notice ([`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)), so a
  run still works when that skill is not installed.
- **The step knows the skill.** Each step names the skill it uses, so you do not have to remember which one comes
  next.
- **In step with upstream.** The owner's `kiss-check-update` (in this repo only, not in the plugin) compares Matt
  Pocock's skills, ponytail, CodeGraph and the Claude Code mods API with their latest releases.

What KISS adds:

- **Few agents.** One implementer and one reviewer, not one agent per ticket: fewer tokens, and each fix goes back
  to the agent that has the context. An agent near its context limit hands over to a fresh one, and a risky ticket gets a
  review of its own. A run with a risky ticket ends with two reviewers, on two models.
  An agent with one model uses one reviewer. A second implementer starts only when it saves 20% or more of the build.
- **Proof in the running product.** The reviewer uses the product (its UI, API or CLI), not only the diff, and
  each ticket has acceptance tests that name their seam.
- **No missed caller.** CodeGraph's `callers` misses some calls: the measured blind spots are in the
  [CodeGraph rule](rules/codegraph.md) ("`callers` is incomplete"). So at each stop the controller runs
  `callcheck.py`, which runs `cgcallers` on each function the new commits remove, rename or re-sign. The reviewer gets
  the same list with its copy of the code, and that copy has a CodeGraph index of its own. `cgcallers` syncs the index, shows each definition of the name
  in its own block, and puts CodeGraph's callers beside a word search of the files that import the function's module
  or package (every file for a method; comments and strings left out, but not a name given to `getattr` as a
  string). It marks each call that CodeGraph missed (`[grep only]`) and each edge CodeGraph only guessed from the
  name (`[cg guess]`). With `pyright` (Python) or `typescript-language-server` (JS/TS) on your `PATH`, its LSP pass
  asks that server for the references and marks each one CodeGraph did not list `[lsp]` (a method on a typed object,
  for example); with no server it says that the pass was skipped.
- **You decide.** Only a choice that is costly to undo becomes a question (`D<n>`, kept in `decisions.md`). A gate
  (the tickets, the merge, a push) asks for your go with its evidence. Nothing is pushed without you.
- **Safety in code.** A guard that code can decide, and whose failure loses data or publishes work, is code with a test: a
  script with a selftest, for example `kiss-dream`'s memory guard, or the `kiss-mini` mod, for example its guard on a
  worker's push. The other safety rules are text that the agent follows.
- **Four agents, one plugin:** Claude Code, Codex, Gemini CLI and Antigravity.
- **Used every day.** The author uses these workflows every day for real development work, and refines them
  continuously. Turn on the [feedback mode](#feedback-mode) to tell us what to improve.

The input of a run is a short product spec and `tickets.json`. The design follows Anthropic's guidance on long-running
harnesses: a feature list, one agent that works one ticket at a time, and an evaluator that uses the product.

### Where the ideas come from

People who build and study coding agents gave these ideas. The benchmark tested two changes: the smaller model and the slim
prompt.

- Anthropic engineers: [Lance Martin](https://claude.dev/blog/unhobbling-agent-harnesses) (prescribe steps only when their order
  matters, check the finished work, measure before and after) and
  [Addy Osmani](https://claude.dev/blog/getting-the-most-out-of-opus-5-6) (start at medium effort, give the agent a way to check
  its own result).
- [Lauren Tan](https://x.com/poteto/status/2128595523787431957), the author of
  [pstack](https://github.com/cursor/plugins/tree/main/pstack): turn rules into tests, take out text that does not help, and
  prove it with a blind comparison.

## Tools you need

KISS installs only on your request, from the official sources, after you see each command. Run
`kiss-doctor setup` (`/kiss:kiss-doctor setup` in Claude Code): it finds your OS, shell and package manager, and, for the
agent you run it from, shows a numbered plan of what is missing, each item with its command, its source and what
it changes. You answer all, none or the numbers: it installs those, one at a time, stops at the first failure,
runs the checks again and lists the steps only you can do. It never runs `sudo` and never edits your shell profile:
it shows those lines for you to run. Name agents to set up those instead (`kiss-doctor setup claude codex`). The plan also
offers two optional kinds of item: the language servers for `cgcallers`' LSP pass (only for a language your repo has
files of), and CodeGraph's MCP server for each agent, added through the agent's own command (Claude Code also gets the
permission `mcp__codegraph__*`). It never runs `codegraph install`. Or install each tool
yourself from its link, once per device, then run `kiss-doctor`: it checks the ones that a run needs.

| Tool | Why | Install |
|---|---|---|
| One of the agents | Runs the skills and the subagents | [Claude Code](https://code.claude.com/docs), [Codex](https://github.com/openai/codex), [Gemini CLI](https://geminicli.com), [Antigravity](https://antigravity.google) |
| git | Worktrees, one commit per ticket | `kiss-doctor setup` (your package manager), or [git-scm.com](https://git-scm.com/downloads) |
| Python 3.9 or later | The scripts (standard library only) | `kiss-doctor setup` (your package manager), or [python.org](https://www.python.org) or [uv](https://docs.astral.sh/uv/) |
| Node.js and npm | CodeGraph runs on Node | `kiss-doctor setup` (your package manager), or [nodejs.org](https://nodejs.org) |
| [CodeGraph](https://github.com/colbymchenry/codegraph) | The index of a kiss-mini worktree, the reviewer's caller checks, the global rule | `kiss-doctor setup`, or `npm install -g @colbymchenry/codegraph` (1.6.4 or later: `kiss-doctor` WARNs on an older one), then `codegraph init "<repo>" </dev/null` in each project (after an upgrade `kiss-doctor` WARNs when an index needs `codegraph index "<repo>"`) |
| [ponytail](https://github.com/DietrichGebert/ponytail) | `ponytail`: the smallest complete change per ticket and the reviewer's rubric F; `ponytail-review`: the reviewer's rubric G (risk, load, speed); `ponytail-debt`: the list of new `shortcut:` comments at the close; `ponytail-audit` and `ponytail-debt`: `kiss-code-clean`'s audit report and debt ledger | `kiss-doctor setup`, or see "Install ponytail" below |
| [Matt Pocock's skills](https://github.com/mattpocock/skills) | `grilling`: the questions; `domain-modeling`: a glossary and ADRs, when the project turns domain docs on; `tdd`: a kiss-mini worker's red-green loop; `codebase-design` and `prototype`: step 1, for an interface change and a decision the owner can try; `diagnosing-bugs`: a kiss-mini worker, a failure it cannot explain; `pr`: a pull request body at the push gate; `research`: prior art in `kiss-harness` step 1 (on your yes), `kiss-system-design`'s research decisions and `kiss-mini`'s question task; `writing-for-agents`: `kiss-housekeeping`'s agent file | `kiss-doctor setup`, or see "Install Matt Pocock's skills" below |
| `cgcallers` (in this repo) | CodeGraph's callers plus a word search of the importing files, before a delete or rename | `kiss-doctor setup` (into `~/.local/bin`, or the folder `KISS_BIN` names), or `install -m 755 skills/kiss-harness/scripts/cgcallers.py ~/.local/bin/cgcallers` (that folder on your `PATH`) |
| [pyright](https://github.com/microsoft/pyright) (optional) | `cgcallers`' LSP pass for Python | `kiss-doctor setup` (for a repo with Python files), or `npm install -g pyright` |
| [typescript-language-server](https://github.com/typescript-language-server/typescript-language-server) (optional) | `cgcallers`' LSP pass for JS/TS (it needs TypeScript 5 or 6: TypeScript 7 has no `tsserver.js`) | `kiss-doctor setup` (for a repo with JS/TS files), or `npm install -g typescript-language-server typescript@5` |
| CodeGraph's MCP server (optional) | CodeGraph's tools in any session of each agent, without KISS | `kiss-doctor setup` (each agent's own `mcp add`: `claude mcp add --scope user codegraph -- codegraph serve --mcp` and the permission `mcp__codegraph__*`; `codex mcp add codegraph -- codegraph serve --mcp`; `gemini mcp add --scope user codegraph codegraph serve --mcp`; `agy mcp add codegraph -- codegraph serve --mcp`) |
| A headless browser (optional) | The reviewer uses a web UI | Chrome or Chromium, or Playwright |
| [agentmemory](https://github.com/rohitg00/agentmemory) (optional) | Step 4 of `kiss-dream` | its README |
| [kami](https://github.com/tw93/kami) (optional) | `kiss-docs pdf`: typesets the PDF; without it you get the Markdown only. The PDF also needs the Python packages weasyprint, pypdf, pymupdf and playwright: `kiss-docs` runs a missing one through `uv`, and names a missing system library in its report | its README |
| [diagram-design](https://github.com/cathrynlavery/diagram-design) (optional) | `kiss-docs pdf`: redraws each figure at a print size; its export needs Chrome or Chromium (`kiss-docs` never downloads a browser); without it you get the Markdown only | its README |

### Install ponytail

`kiss-doctor setup` installs it for the agent you run it from, or each agent you name (Codex: then open `/hooks`, trust its two hooks and
start a new thread; Antigravity: by hand). Upstream steps: [INSTALL.md](https://github.com/DietrichGebert/ponytail/blob/main/INSTALL.md).

### Install Matt Pocock's skills

KISS uses nine of them: `grilling`, `domain-modeling`, `tdd`, `codebase-design`, `prototype`, `diagnosing-bugs`,
`pr`, `research` and `writing-for-agents`. Install them once per agent, in one way only: two installs give you every skill twice. KISS
needs no `/setup-matt-pocock-skills`, because it does not use his issue-tracker skills.

`kiss-doctor setup` installs them for the agent you run it from, or each agent you name (Antigravity: copy the nine skill folders from a
clone into `~/.gemini/config/skills/`, by hand). Upstream steps: [mattpocock/skills](https://github.com/mattpocock/skills).

### User-only skills

A user-only skill has `disable-model-invocation: true` in its frontmatter: only you can start it (its slash command
or its name), and the model cannot call it. KISS cannot call such a skill for you, so `kiss-doctor` fails a skill
KISS calls that is user-only: install it again from its source (above), or delete that line from your own copy of
it. KISS's own skills that you start now and then (such as `kiss-doctor`, `kiss-code-clean`, `kiss-system-design` and `kiss-docs`) are user-only on purpose.
`kiss-housekeeping` and the `kiss-harness` close follow the steps of `kiss-docs` by reading its files after your yes,
so you type no second command.

If a skill is missing, a run still works: KISS follows its own copy of the same rules
([`references/spec-and-tickets.md`](skills/kiss-harness/references/spec-and-tickets.md) and its prompts), and
the first line of the run's `progress.md` records which skills the run used.

## How a run goes

1. **Questions.** The controller settles every open decision with you, in rounds, each numbered `D<n>` with its
   recommended answer (Matt Pocock's `grilling` when installed). Each answer goes into `decisions.md` at once.
   Only a choice that is costly to undo is a question; a two-way door (a name, a default you can change later)
   takes the recommended answer, and you see it at the tickets gate.
2. **Spec and tickets**, by rules adapted from Matt Pocock's `to-spec` and `to-tickets`: user stories, test seams,
   thin slices through every layer, a refactor first, blocking links. Each acceptance line names its seam. You
   answer the test seams once, as a decision, and approve the tickets.
3. **Build:** one implementer, one ticket at a time, with ponytail, in a worktree under the git-ignored
   `.kiss/worktrees/`. When the plan at the tickets gate has two implementers, each one has its own worktree and its own
   tickets, and the controller merges their finished commits between two turns. Heavy tests wait in one queue for the
   whole computer; the `Heavy tests:` line of `.kiss/project.md` names them. Each ticket ends with what it skipped
   and any risk. When your full check is slow and your repo has CI, a `Remote proof:` line in `.kiss/project.md` names
   your own command that tests one commit there (the tickets gate offers it once per project): the controller starts
   it at each stop, beside the work, and the run cannot close while one is open or failed. It pushes only to a test branch, on your yes for the run or a standing yes
   for that one repo on that one host; when CI cannot run, the close uses the local full check
   ([remote-proof.md](skills/kiss-harness/references/remote-proof.md)).
4. **Review:** one reviewer uses the running product (with two implementers, one for the work of each, then your strongest
   model for the whole), with rubric A to G (`ponytail-review` for risk, load and
   speed). The controller sorts the findings: a wrong result, a broken command or link, data, security, a guard or
   a rule of yours is always fixed; a low finding with no effect on a user, data or a rule goes to the log, which
   you see at the merge gate. The same implementer fixes each one and names the test that failed before and passes
   now; the controller checks those, and the same reviewer rechecks in the product only critical, high or
   reproduced findings, and work from a decision of yours. At most 2 fix rounds per review and 3 per run, then a gate (none when only low or medium
   findings that touch no guard, data or rule of yours are left: the merge gate offers them as one `/kiss-mini`
   task). An item you ask to fix at the merge gate has its own 2 rounds. A risky ticket gets its own review (with its own 2 fix rounds, outside the 3) only when it guards real data, later tickets build on its guard, or it changes styles that several pages share;
   meanwhile the implementer builds the tickets that do not depend on it.
5. **Close**, after the last fix round: the docs Upkeep (`kiss-housekeeping`) when `.kiss/project.md` names a docs
   gate (with no `Docs gate:` line it asks you once whether to do a docs First run, and records a no); when the repo
   has a living FSD or the run added a change FSD, one question, "Update the FSD now with kiss-docs?" (a yes puts the
   run's change into the living FSD before the full check); the
   controller's own full check at the head, written as `Full check at <sha>: <result>`; the list of new `shortcut:`
   comments (`ponytail-debt`); a look back at the run (each mistake becomes a proposed check or a rule, each a yes/no
   at the merge gate; an unanswered one is kept and asked first by the next run); one metrics line (subagents, fix
   rounds, rechecks, headless sessions, minutes against the budget, and on Claude Code the tokens per role and the
   CodeGraph share (v2): CodeGraph calls against symbol searches and code reads, with literal searches, greps after a
   pipe or on docs or data, counts and blocked calls apart), recorded one
   line per run in `.kiss/runs/metrics.md` and refused unless that full check passed at the head; and the merge gate,
   which names each commit made after the full check with the checks it got: one yes, or none when
   `.kiss/project.md` says `Merge: after a green close`. The merge is built and checked in a temporary worktree
   beside your main checkout, and main moves to that tested commit by a fast-forward. Then the run's worktree
   and its merged branch are removed, never by force: one with uncommitted files stays, and you are asked,
   also about a git-ignored file that no build made (a local database, an `.env`). A push, a tag
   or a release always asks (only a remote proof's test branch can have a standing yes).

The controller asks you two kinds of thing. A **decision** (`D<n>`) is a choice about the product, its data, its
interfaces or its tests, and goes into `decisions.md`. A **gate** (the tickets, more rounds, the budget, the
merge, a push) is a go or no-go with its evidence, and has no number. Routine steps (the branch, a commit per
ticket, the docs) are not questions.

Matt Pocock's `code-review` is not part of a run: the reviewer and `ponytail-review` cover it.

## The CodeGraph rule: one per device, for each agent

[`rules/codegraph.md`](rules/codegraph.md) tells every agent how to use CodeGraph: ask it about code you do not
know yet, read or search directly when you know the file or the exact text, which index, a `-p` on every call, the gaps
of `callers`, and how to brief a subagent. Each agent you use needs it once per device:

| Agent | Where it goes | Command (from this repo's folder) |
|---|---|---|
| Claude Code | its own file, `~/.claude/rules/kiss.md` (`CLAUDE_CONFIG_DIR` moves it) | `mkdir -p ~/.claude/rules && cp rules/codegraph.md ~/.claude/rules/kiss.md` |
| Codex | `~/.codex/AGENTS.md` | `cat rules/codegraph.md >> ~/.codex/AGENTS.md` |
| Gemini CLI | `~/.gemini/GEMINI.md` | `cat rules/codegraph.md >> ~/.gemini/GEMINI.md` |
| Antigravity | loaded automatically from the installed KISS plugin (`rules/codegraph.md`), or `~/.gemini/GEMINI.md` | installed with KISS (or `cat rules/codegraph.md >> ~/.gemini/GEMINI.md`) |

`kiss-doctor setup` does this for you, on your answer. For Claude Code it writes the copy and leaves your `CLAUDE.md`
alone. A later update changes only that file: an older or edited copy is replaced, after a backup whose name does not end in `.md`, so
keep your own lines in your own file, not in the copy. An exact section already in `CLAUDE.md` stays. An older or edited section moves: setup writes
the copy, backs up `CLAUDE.md` beside it, and removes the section, with your other lines kept. A hand-edited section with half or fewer of the rule's bold lead-ins counts as your own: it stays beside the new copy. Claude Code loads the file when a session
starts, so start a new session. **When you uninstall KISS:** `rm ~/.claude/rules/kiss.md*`; a `CLAUDE.md.kiss-backup-*` beside `CLAUDE.md` is yours to remove too.

For the other agents, setup appends the rule, and replaces an older or edited copy: the section that holds
it (from the heading above it, or from its first line under the file's `# ` title or after a `CODEGRAPH_END` line, to
the next heading of the same or a higher level, at least the next `#` or `##`, or a `CODEGRAPH_START` line) becomes `rules/codegraph.md`, after a backup beside the file that keeps your own lines. Read the file first: append it once, not again on each update. If `codegraph install` added a
`CODEGRAPH_START`/`CODEGRAPH_END` block to the same file, delete that block.

## Use it in a project

1. Index the repo: `codegraph init "<repo>" </dev/null`.
2. On the first run, the controller drafts `<repo>/.kiss/project.md` from the repo (from
   [`templates/project.md`](skills/kiss-harness/templates/project.md)) and asks you only about the gaps: how to run
   and test the project, how to start it for a reviewer, the rules a reviewer checks, the traps, and whether
   domain docs (a glossary and ADRs) are on.
3. Add `.kiss/` and `.playwright-mcp/` to the repo's `.gitignore` (or `.git/info/exclude`). To track a part of `.kiss/`,
   add only `.kiss/runs/`, `.kiss/worktrees/` and `.kiss/scratch/`.
4. Ask your agent: "build <feature> with the KISS harness". The skill takes you through the spec and the tickets,
   asks you each decision, and waits for your yes at each gate: the tickets, the merge and any push.

The whole flow is in [`skills/kiss-harness/SKILL.md`](skills/kiss-harness/SKILL.md), with its close in
[`references/close.md`](skills/kiss-harness/references/close.md) and its pause and clock in
[`references/clock.md`](skills/kiss-harness/references/clock.md). How each agent starts and
continues a subagent is in [`references/agents.md`](skills/kiss-harness/references/agents.md).

## Feedback mode

Off by default. When it is on, every KISS skill ends its run with one **KISS feedback** block: the skill and the
KISS version, the numbers of a harness run (time, tokens, fix rounds; no run name), what went wrong or was unclear, and each proposed change as a KISS file, a line and the new text. The
block holds no name, path, code, data or secret of your project. The rule is [`rules/feedback.md`](rules/feedback.md).

Turn it on with the environment variable `KISS_FEEDBACK=1`, in one of these places, never in the plugin's own files
(that would turn it on for every user):

- Claude Code's `~/.claude/settings.json`, for every Claude Code session: `"env": { "KISS_FEEDBACK": "1" }`;
- your shell profile, for every agent: `export KISS_FEEDBACK=1`;
- a project's `.claude/settings.local.json`, for that project only: `"env": { "KISS_FEEDBACK": "1" }`.

`kiss-doctor` reports the mode and where it is set in every run. Ask your agent for `kiss-doctor feedback on` or
`kiss-doctor feedback off`; the skill runs `doctor.py feedback on|off <claude|codex|gemini|antigravity>` with its own
agent's name. `claude` sets the mode in Claude Code's user settings (`"1"` or `"0"`, so off wins over a shell profile),
with a timestamped backup beside the file when it exists. The others change no file: `codex` prints the
`shell_environment_policy` lines for `config.toml`, and `gemini` and `antigravity` print the export line for your shell
profile. Start a new session after it. A run that turns the mode on gives no block, because the mode was off at its start.

Unset it, or set any other value, to turn it off. A line in each skill runs `rules/feedback.py` when the skill
loads (a Claude Code inline command): with the mode off it prints nothing, so the skill has no feedback step and the
run makes no feedback call; with it on it prints the step with the rule and the KISS version, so the run reads no
file outside your project. The other agents run the same command at the end of the run. A policy that disables
skill shell execution (`disableSkillShellExecution`) turns the mode off.

Post the block as an issue on the KISS repo with the
[KISS feedback template](https://github.com/Rex57/KISS/issues/new?template=kiss-feedback.md), or paste it into an
agent session in a KISS checkout to apply it. Read it before you post: the repo is public.

## Work on KISS

- Where the code lives: the code map in [ARCHITECTURE.md](ARCHITECTURE.md).
- How to test a change: [docs/operations/run-the-tests.md](docs/operations/run-the-tests.md). One command runs all the tests at
  the same time, in 23 seconds in place of 125.
- How to release: [docs/operations/release.md](docs/operations/release.md).
- The rules for an agent: [AGENTS.md](AGENTS.md).

## License

Apache License 2.0 ([`LICENSE`](LICENSE)), from the release after v1.0.1; releases up to v1.0.1 stay under the MIT
License. The author is Nanami (Rex57): every copy and derivative must keep [`NOTICE`](NOTICE) with that credit.
When KISS helped you build something, a mention is welcome (not required). The rules adapted from Matt Pocock's
skills keep his MIT license: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
