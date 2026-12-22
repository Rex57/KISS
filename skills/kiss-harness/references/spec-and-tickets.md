# The questions, the spec and the tickets

The controller's rules for steps 1 and 2. The interview, spec and ticket rules are adapted from Matt Pocock's skills
`grilling`, `to-spec` and `to-tickets` (https://github.com/mattpocock/skills; MIT License, Copyright (c) 2026 Matt
Pocock), so that a run without his skills follows the same rules. Its full license: THIRD_PARTY_NOTICES.md at the KISS repo root.

## The questions (step 1)

When the `grilling` skill is installed, use it, with two changes: its `Q<n>` label becomes `D<n>`, and only a
one-way door goes into a round (SKILL.md, "Asking the owner"). A gate never uses the round format. Otherwise, ask
the same way:

- **Map the decisions as a tree:** each decision opens the ones that depend on it.
- **Ask in rounds.** One round asks every open decision whose earlier decisions are settled (the frontier). Number
  each one `D<n>`, in one sequence for the whole run, and give your recommended answer, worded so that "yes" accepts
  it. Then wait for the answers.
- **Facts are your job, decisions are the owner's.** Never ask the owner what the code, the docs or a tool can tell
  you: look it up (a subagent, for a long search). Put each one-way door to the owner; a two-way door takes your
  recommended answer as a default.
- **Stop when no decision is open**, then ask the owner to confirm that you share one understanding. Act only after
  that yes.

Write each settled decision into `R/decisions.md` at once, one line each, under the same `D<n>` the owner saw:
`D<n>. <the question>: <the answer> (owner | recommended, accepted | default)`.
When the facts file sets domain docs on, also use the `domain-modeling` skill (or the project's own way) for a term
that needs a fixed meaning (`GLOSSARY.md`) and for a decision that is hard to reverse (an ADR).

## The spec (step 1)

Write `R/spec.md` from `templates/spec.md`. Read the code first, and use the project's glossary words.

- **Problem and solution** from the user's point of view, not the code's.
- **User stories:** a long numbered list, `As a <actor>, I want <feature>, so that <benefit>`, that covers every
  part of the feature.
- **Implementation decisions:** the modules to build or change, their interfaces, schema changes, API contracts and
  the owner's technical rulings. No file paths and no code: they go stale (the one exception is in the
  acceptance-line rule). A rule that applies to several modules gets its own bullet that names each module. A prototype's snippet that states a
  decision better than words (a state machine, a schema, a type) may stay, marked as from a prototype. For each
  one-way door, list the options rejected and why. A changed module interface or seam is written in
  `codebase-design`'s words (module, interface, seam, depth) when that skill is installed.
- **Security, privacy, observability:** one line each, "no change" or "none" when that is so.
- **Testing decisions:** a good test checks behaviour through a public interface, never internals. The **seams** are
  the public interfaces the tests go through: prefer an existing seam, the highest one, and as few as possible (one is
  best). Name similar tests in the repo to copy. The seams are one decision `D<n>` of step 1, asked once.
- **Out of scope**, and **Done means**: the steps by which the owner checks the result in the running product.

## The tickets (step 2)

- **Tracer bullets:** each ticket is a thin slice through every layer it needs (schema, API, UI, tests), never one
  layer alone. A finished ticket can be shown or checked on its own.
- **Size:** each ticket fits one fresh context window.
- **Refactor first:** "make the change easy, then make the easy change". A refactor that makes later tickets easy is
  its own ticket, first.
- **Blocking links:** `depends_on` names only a ticket whose result this one needs, never the order you prefer: a
  ticket behind a risky one waits for its whole review. A ticket with none can start first.
  The implementer works in file order, so put each ticket after the tickets it depends on.
- **A wide refactor** (one mechanical change that breaks many callers at once, such as a renamed column) is not a
  tracer bullet. Do it in three stages: add the new form beside the old one; move the callers in batches sized by
  how far the change reaches, each batch a ticket after the first stage; then remove the old form, in a ticket after
  every batch. When a batch cannot pass alone, end with one ticket that joins and checks them all.
- **Acceptance lines** are the definition of done. Each one names its seam: `through <seam>: <what a person or a
  test sees>`. No file paths or code in a ticket's `spec` or `acceptance` (except the citation of a fact, by the rule "A fact you write" in SKILL.md); `files` and `symbols` are only hints for
  the implementer and the reviewer. A line that only the reviewer can check (the running product, or a reader's judgement) starts
  with `(reviewer) `; the implementer runs every other line before it sets `passes`. A line that needs a live system is a `(reviewer)`
  line: the implementer never touches one. A `(reviewer)` line that needs a
  read-only command on a live system names its `D<n>`, and that ruling names the exact commands.
- **Failure paths and totals** each get their own acceptance line:
  - A ticket that makes state outside its process (a container, a file, an account, a plugin, a database): one
    line for an interrupt, and one for a failure after the first write.
  - A deploy ticket: one line through the built artifact, not the source.
  - A ticket whose caller has a timeout: name that timeout as a time window.
  - A line that measures a total (a count, a score) also names what must not get worse item by item.
  - A line that ties a count to an existing list's count reads that list's selection first, and names each item the
    list includes that the line excludes.
  - A text the user sees (a message, a warning) is copied word for word from its decision.
  - A ticket that changes when or where a rule runs puts each reader of that rule (from `codegraph callers`) in
    `symbols`, and its spec names the rule each reader keeps.
  - A ticket that adds or changes a message to an agent (a continue message, a prompt line): check it against that
    agent's standing prompt, and give it an acceptance line that names what the agent then does.
- **A ticket and a fix line** that does one of these:
  - A guard: list every route to the guarded action (each button, API call, record write, wizard, and place that runs
    code a user wrote), each with its own acceptance line for the refused case.
  - A check that a thing is there or gone (a file, a folder, a repository, a branch): name each state (missing; there and
    valid; there but of another kind; a pointer to a target that is gone), each with its expected result and a test.
  - A clean-up of bad values: list the fields where an empty value has a meaning of its own, and ask the owner what a bad
    value becomes there.
  - A lock, a trigger or a foreign key: a line with two writers at once, in both orders (a deadlock shows only there).
  - A text in a repo page: name a decision by the page's own numbers or in words, never by the run's `D<n>`.
  - A size, a width or a layout: name its neighbours, and measure the whole row and each neighbour before and after, at
    each tested width.
  - A counter or a filter that matches text: run it on the run's own rows (`R/calls.jsonl`, or the project's real data)
    before its recheck, and give the count.
- **A value from a prototype** (a size, a time, a colour) names the decision it follows; when a decision sets the
  rule, the line states the rule, not only the value.
- **A deletion** of code as dead or reached only by tests cites a check of every caller's input shapes (`cgcallers`
  and the arguments each caller passes).
- **Ask the owner** about the breakdown: is the size right (too large, too small), is each blocking link real,
  should a ticket be merged or split? Change the list until the owner says yes.
