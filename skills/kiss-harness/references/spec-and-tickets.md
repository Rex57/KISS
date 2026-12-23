# The questions, the spec and the tickets

The controller's rules for steps 1 and 2. The interview, spec and ticket rules are adapted from Matt Pocock's skills
`grilling`, `to-spec` and `to-tickets` (https://github.com/mattpocock/skills; MIT License, Copyright (c) 2026 Matt
Pocock), so that a run without his skills follows the same rules. Its full license: THIRD_PARTY_NOTICES.md at the KISS repo root.

## The questions (step 1)

When the `grilling` skill is installed, use it, with two changes: its `Q<n>` label becomes `D<n>`, and only a
one-way door goes into a round (SKILL.md, "Asking the owner"). A gate never uses the round format. Otherwise, ask
the same way:

- **Ask in rounds.** One round asks every open decision whose earlier decisions are settled. Number each one `D<n>`, in
  one sequence for the whole run, and give your recommended answer, worded so that "yes" accepts it. Then wait for the
  answers.
- **Facts are your job, decisions are the owner's.** Never ask the owner what the code, the docs or a tool can tell
  you.
- **Stop when no decision is open**, then ask the owner to confirm that you share one understanding. Act only after
  that yes.

With `grilling` or without it: a fact that shows only at run time (what an early-access API does) you try yourself in a
scratch folder, before the tickets gate.

Write each settled decision into `R/decisions.md` at once, one line each, under the same `D<n>` the owner saw:
`D<n>. <the question>: <the answer> (owner | recommended, accepted | default)`.

## The spec (step 1)

The placeholders of `templates/spec.md` say what each section of `R/spec.md` holds. Use the project's glossary words.

- **No file paths and no code:** they go stale. A prototype's snippet that states a decision better than words (a state
  machine, a schema, a type) may stay, marked as from a prototype.
- **The test seams** are the public interfaces the tests go through: an existing seam before a new one, the highest one,
  and as few as possible (one is best). They are one decision `D<n>` of step 1, asked once: each seam with what it catches
  and what it misses.

## The tickets (step 2)

- **Tracer bullets:** each ticket is a thin slice through every layer it needs (schema, API, UI, tests), never one
  layer alone. A finished ticket can be shown or checked on its own, and it fits one fresh context window.
- **A refactor** that makes later tickets easy is its own ticket, first. A wide one (one mechanical change that breaks
  many callers at once, such as a renamed column) is not a tracer bullet: one ticket adds the new form beside the old
  one, the next ones move the callers in batches, and the last one removes the old form. When a batch cannot pass alone,
  one ticket at the end joins and checks them all.
- **Blocking links:** `depends_on` names only a ticket whose result this one needs, never the order you prefer: a
  ticket behind a risky one waits for its whole review. The implementer works in file order, so put each ticket after
  the tickets it depends on.
- **Acceptance lines** are the definition of done. Each one names its seam: `through <seam>: <what a person or a
  test sees>`. A text the user sees stands there word for word. A ticket's `spec` and `acceptance` hold no file path and no
  code (except the citation of a fact, by the rule "A fact you write" in SKILL.md); `files` and `symbols` are hints for the
  implementer and the reviewer. `files` also plan the implementers (`tickets.py plan`): two tickets that name one file are
  built one after the other, so name each file a ticket changes, written the same way in every ticket.
- **A `(reviewer) ` line** is one that only the reviewer can check: the running product, a reader's judgement, or a live
  system, which the implementer never touches. It starts with `(reviewer) `; the implementer runs every other line before
  it sets `passes`. A line that needs a read-only command on a live system names its `D<n>`, and that ruling names the
  exact commands.
- **An owner judgement** (art, tone) is never an acceptance line: it is a decision `D<n>` with its checkpoint, and the
  merge gate lists it as its own row.
- **Failure paths** get their own acceptance line:
  - State outside the process (a container, a file, an account, a database): one line for an interrupt, and one for a
    failure after the first write.
  - A deploy: one line through the built artifact, not the source.
  - A time window (freshness, staleness, a timeout, also the caller's): a test that runs the clock past that window. A test
    inside the window passes while the feature fails later.
  - A total (a count, a score): what must not get worse item by item.
- **A change to something that others read** (a shared rule, a message to an agent, a stored value): name each reader in
  `symbols` or in the spec, and say what that reader does after the change.
- **A ticket and a fix line** that does one of these also names:
  - A guard: every route to the guarded action (each button, API call, record write, wizard, and place that runs
    code a user wrote), each with its own acceptance line for the refused case.
  - A check that a thing is there or gone (a file, a folder, a repository, a branch): each state (missing; there and
    valid; there but of another kind; a pointer to a target that is gone), with its expected result and a test.
  - A clean-up of bad values: the fields where an empty value has a meaning of its own, and the owner's answer on what a
    bad value becomes there.
  - A lock, a trigger or a foreign key: two writers at once, in both orders (a deadlock shows only there).
  - A size or a layout: its neighbours, measured before and after at each tested width.
  - A counter or a filter that matches text: a run of the built code on the project's real data, with the count, before its
    review or recheck. Fixture lines do not show the false matches.
  - A text in a repo page: a decision by the page's own numbers or in words, never by the run's `D<n>`.
