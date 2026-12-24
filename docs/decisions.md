# The decision log

> Status: current · Owner: Rex57 · Reviewed: 2026-12-23

Commit: 0b0c4b0c964c.

## How to read this page

This page is a log: a new decision goes on top with the next number, and an old entry keeps its words. The owner
accepted DEC-1 to DEC-30 on 2026-12-21. They were read out of the git history, the releases and the README, so their
evidence is marked inferred.

- The date is the date of the first commit that holds the decision. The release is the first one that ships it.
- "The history gives no reason" and "shows no other option" are gaps for the owner to fill.
- The rules that follow from these choices are in [SPEC.md](../SPEC.md). How the parts fit is in
  [ARCHITECTURE.md](../ARCHITECTURE.md). The words are in the [glossary](reference/glossary.md).

## DEC-51 (2026-12-24): Two remote proofs in a row that could not run end the proofs of a run

- **Decided:** After one "could not run", the next proof still runs. After two in a row, no more proofs run, and the close uses the local full check. One is enough when origin did not list its branches after the command. This changes DEC-30.
- **Why:** In the first real run of version 4, CI had no free computer once. Every later proof was then refused, so the controller started the project's command by hand, and nothing checked what it pushed.
- **Rejected:** No limit: each proof can take 60 minutes, and the close waits for it. A new proof also when origin did not list its branches: it would read a wrong push of the earlier command as one that was there before.
- **Evidence:** the owner's yes of 2026-12-24, release v4.0.1.

## DEC-50 (2026-12-23): With two implementers, the strongest model reviews the whole

- **Decided:** The work of each implementer gets a review of its own, by the next model below the strongest. After both are merged, the strongest model reads the whole change. In the product it checks what both touched, the lines that need both, each fix of the first two reviews, and again each line that only a reviewer can check. With a risky ticket it checks every line again. A `Models:` line of the facts file wins.
- **Why:** The first reviews already tested the parts, so a second full test costs time and finds little. A line that only a reviewer can check has no automatic test, so a later change by the other implementer could break it and nobody would see it. Such lines are 15 to 20% of the acceptance lines of past runs.
- **Rejected:** The reviewer of the last part also checks the whole: the owner wants the strongest model there. A full second test each time: in the replay it takes back 4 to 11 points of the time saved.
- **Evidence:** the owner's answers of 2026-12-23, release v4.0.0. The numbers come from a replay of past runs, not from a real run with two implementers.

## DEC-49 (2026-12-23): The offer of tests on CI comes once, before the build

- **Decided:** `tickets.py plan` prints the offer of a remote proof for the tickets gate, when the facts file has no answer, the repo has a CI workflow, and the full check takes more than 10 minutes or this computer cannot run two heavy tests side by side. One question has three answers: yes always, yes with a question at each run, or no. The answer goes into the facts file. This adds to DEC-30.
- **Why:** The offer was only in the steps before a project's first run, and no facts file on the owner's computer had an answer. A question in the middle of a build stops the run when the owner is away.
- **Rejected:** A question at each run: a standing yes for one repo and one branch pattern is enough.
- **Evidence:** the owner's answer of 2026-12-23, release v4.0.0.

## DEC-48 (2026-12-23): One queue for the heavy tests of a computer

- **Decided:** Each heavy command and each browser check starts through `heavy.py`. The first one starts at once. Another one starts beside it only when the free memory covers all needs and 2 GB more, and the load is below the number of cores. A value that is not known means: wait. The queue is one for the whole computer, and its files hold numbers only. The messages that held the product checks are gone.
- **Why:** In a large project, heavy tests, the product and the browser take at least 52% of an implementer's time. Two agents that test at the same time can fill the memory of a small computer. A message between agents needs a turn of a model; the queue adds about 0.03 seconds to a test.
- **Rejected:** Every other agent stops while a heavy test runs: in the replay that takes back half of the time saved in a large project, and one more agent added only 3 MB of memory. A list of allowed commands: the need of a test is a fact of the project.
- **Evidence:** the owner's answers of 2026-12-23, release v4.0.0.

## DEC-47 (2026-12-23): Two implementers when the tickets allow it

- **Decided:** A script plans one or two implementers from the links between the tickets and the files they name. It plans a second one only when that saves 20% or more of the build weight. Tickets that need each other stay with one implementer. Each implementer has its own worktree and branch, and the controller merges their finished commits between two turns. The owner sees the plan at the tickets gate. This replaces "one subagent builds all tickets" in DEC-2.
- **Why:** In a replay of 54 past runs, 25 pass the limit, and their build and review take 27 to 42% less time. A second pair of agents costs about 2 dollars in a run of about 35.
- **Rejected:** Three or more implementers: a third one adds 1 to 5 points. One agent per ticket: each new agent reads the code again.
- **Evidence:** the owner's yes of 2026-12-23, release v4.0.0. The replay is a calculation; no real run with two implementers is measured yet.

## DEC-46 (2026-12-23): The reviewer works while it waits, and repeats each action

- **Decided:** The reviewer starts the product first and reads the code while it starts. Checks that share no data run at the same time, unless the facts file says one at a time. It does each action that changes something twice, and once stops it half-way and runs it again.
- **Why:** In 18 reviews of a large project the tools took 75% of the time: 79% of the time went into browser checks and the product, and 1% into CodeGraph. In the benchmark no review of 8 found a fault that shows only when a stopped command runs again.
- **Rejected:** Fewer product checks: they find the faults that tests miss.
- **Evidence:** the owner's yes of 2026-12-23, release v4.0.0. A benchmark of 8 reviews on a change with 4 planted faults, against the prompt just before DEC-45: both found all 4 in every run, at about the same cost. So the change loses nothing there, and a gain is not proven. The two lines about time are not measured: the ticket has no screen.

## DEC-45 (2026-12-23): The reviewer's copy has its own index

- **Decided:** The command that makes the reviewer's copy also makes a CodeGraph index of that copy and prints the callers of each function that the commits remove, rename or re-sign. The CodeGraph commands in the prompt name the copy, never the implementer's worktree.
- **Why:** In a large project 15 of 18 reviewers asked CodeGraph nothing. 74% of their reads and searches were in their own copy, which had no index, and the prompt warned that the index of the worktree can show newer code.
- **Rejected:** The order to ask, in words only: reviewers did not follow it.
- **Evidence:** the owner's yes of 2026-12-23, release v4.0.0. A benchmark of 8 reviews, against the prompt of version 3.1.0: all 8 made the index and got the list. They found 8 of 16 known faults (before: 9) and cost 17% more on average ($0.96 against $0.82), over the limit of 15% that the plan had set. One run made most of that difference, and CodeGraph was 1% of the text it read. No function in those two diffs had callers to list, so the worth of the list is not measured.

## DEC-44 (2026-12-23): No half report, and no answer from the wrong index

- **Decided:** `metrics.py --last` saves only a finished report with a whole JSON block, and joins a report that is split over messages. An empty report file stops the next step. `prompt.py start` refuses a run whose main checkout has a CodeGraph index and whose worktree has none. After an edit, an agent syncs in the same command as its question.
- **Why:** In 101 real agent transcripts, 2 had no finished report, and the script printed an old or a partial text for both. In a worktree with no index of its own, CodeGraph answers from the main checkout with no warning. In a large project, agents asked 23 of 93 questions after an edit with no sync.
- **Rejected:** A rule in words only: the old rule already ordered both the index and the sync.
- **Evidence:** the owner's request of 2026-12-23, release v4.0.0.

## DEC-43 (2026-12-23): The feedback block holds the run's numbers

- **Decided:** The feedback block of a kiss-harness run holds the metrics line as `metrics.py --record` prints it: counts, minutes, tokens. It holds no run name, and the script writes no path into it.
- **Why:** A user's block told what went wrong, but not what the run cost. With the numbers, KISS can compare versions on real projects.
- **Rejected:** The line of `metrics.md`: it starts with the run's name, which can name the project.
- **Evidence:** the owner's request of 2026-12-23, release v4.0.0.

## DEC-42 (2026-12-23): CodeGraph for unknown code, a direct read for known code

- **Decided:** An agent asks CodeGraph how an area works, what calls a function and what a change breaks. When it knows the file or the exact text, it reads or searches directly. The check of every caller before a delete, a rename or a new signature stays. No brief holds a seed, also not the brief of kiss-mini. This replaces the order in DEC-4 and the seed in DEC-18.
- **Why:** Agents did not follow the old order. In a large project, 35 implementers asked CodeGraph 107 times about a name or an area, and searched the text 945 times for a name that the index holds. An answer was enough: only 5 times did an agent search the same name again, each time after CodeGraph did not find a name. In the benchmark, three pairs of runs took 35% less time without CodeGraph, and the same checks passed. The new rule itself is not measured yet.
- **Rejected:** No CodeGraph: a word search does not tell a call from another use of the word. CodeGraph alone for callers: on 80 functions of a large project it found 83% of the call lines, so `cgcallers` stays.
- **Evidence:** the owner's yes of 2026-12-23, release v4.0.0.

## DEC-41 (2026-12-23): The harness writes no brief and no seed

- **Decided:** `briefs.py` and `tickets.py render` are gone. The implementer reads the ticket and finds the code itself. A `tickets.json` of an older run that holds `seeds` is still accepted.
- **Why:** In a large project, 15 agents with a seed made 32 reads before their first edit (the median), and 17 without one made 19. Some of the 17 had easier work, a fix round, so this shows only that a seed saved no reading that we could see. No step of version 4 starts the script.
- **Rejected:** A faster `briefs.py`: it would give the same text sooner, and the text did not help.
- **Evidence:** the owner's request of 2026-12-23; commit 8d18900, release v4.0.0.

## DEC-40 (2026-12-23): A skill text names goals, limits and formats, not each step

- **Decided:** Each skill keeps its safety checks, the owner's yes, the facts a model cannot know, the formats that a script reads, and one final check against clear criteria. A step that a strong model takes by itself is out, and so is a second copy of a rule that a script holds. On Claude Code, a new implementer starts only on the mark of `metrics.py --context`; the other agents have no such mark and keep the change after two turns in a long run.
- **Why:** A fixed method slowed the implementer with no better result (DEC-36). The texts are 16% shorter. Two independent readers compared old and new; six lost rules went back in, and one gate was made exact.
- **Rejected:** A target length for each text: a guard can be lost to reach a number.
- **Evidence:** the owner's request of 2026-12-23; commits 4be9d44, a37da99, f75f86c, 98c0de2, 81570e6, d86ecd7, cdf3d13, 8218dd7, 0e0e956, 5a74072, b076a00, release v4.0.0. The benchmark did not measure these texts.

## DEC-39 (2026-12-22): The benchmark is public, and its raw results are not

- **Decided:** `bench/` holds the tasks, their hidden checks, the scripts and the averages in `report/result.md`. The logs and diffs stay in `bench/results/`, which git ignores. `publish` writes names and numbers only, and it refuses a path, a private word, and a repo with no list of private words.
- **Why:** Another computer can repeat a test, and a user can see what a change gave. A log holds paths and text of the owner's device.
- **Rejected:** The benchmark in the owner's ignored folder: it would stay on one computer.
- **Evidence:** the owner's answers of 2026-12-22; commit bbb08ac, release v4.0.0.

## DEC-38 (2026-12-22): One command runs every test at the same time

- **Decided:** `tools/run_tests.py` starts all tests together, or only those of the files it gets. `proof.py` runs the parts of its selftest at the same time, and the mod's tests are in four files.
- **Why:** The tests took 125 seconds, and an agent waits for them many times in a run. They take 23 now.
- **Rejected:** A test runner from a package: the scripts use the standard library only.
- **Evidence:** the owner's answers of 2026-12-22; commits 87fa005, 132cecd, eb986fd and 0cb19a1, release v4.0.0.

## DEC-37 (2026-12-22): The risk of the tickets picks the model

- **Decided:** The next model below the strongest builds a run with no risky ticket. The strongest one builds a run that has one, and two reviewers on two models read that run at its end. A `Models:` line in the facts file still wins.
- **Why:** In the benchmark the smaller model passed the same ticket checks for less than half of the cost, with 3 points fewer edge cases. As reviewers the two models each found 2 or 3 of 4 known faults, and not the same ones.
- **Rejected:** The strongest model for every run, and more effort for the smaller one: it cost more than twice as much with no better result.
- **Evidence:** the owner's answers of 2026-12-22; bench/report/result.md, m2 and m3; commit cc3f55f, release v4.0.0.

## DEC-36 (2026-12-22): The implementer gets a goal and limits, not steps

- **Decided:** The implementer's prompt is 40% of its old length. The smallest change, a test per acceptance line that fails once without the change, and the caller check stay. The brief, the CodeGraph steps, the `tdd` skill, the smoke check and the mutants are out; the controller runs the caller check.
- **Why:** With the same model and the same checks passed, a ticket took 48% less time and 17% less cost.
- **Rejected:** No KISS prompt at all: the plain request wrote more product code, 102 lines against 71.
- **Evidence:** the owner's answers of 2026-12-22; bench/report/result.md, m3 and m4; commit 3cfc010, release v4.0.0.

## DEC-35 (2026-12-21): The leak scan and the version check are scripts

- **Decided:** `tools/leak_scan.py` reads each new commit for private words before a push. The words stay in a local file that git ignores, and with no list the script refuses. A selftest compares the version of the four manifests.
- **Why:** The scan was typed by hand for each push. A list in the public repo would publish the words.
- **Rejected:** The word list or generic patterns in the script.
- **Evidence:** the owner's answers of 2026-12-21; commits 117d3aa and 62bb817, release v3.1.1.

## DEC-34 (2026-12-21): Which safety rules are code

- **Decided:** A guard that code can decide, and whose failure loses data or publishes work, is code with a test: a script, or the kiss-mini mod. The other safety rules stay text that the agent follows.
- **Why:** The damage behind the text rules can be undone, or something else already protects the work. For a push without a yes, the weak one, no failure was seen.
- **Rejected:** A script for each text rule, and a block of every push by the harness's own agents (Claude Code only).
- **Evidence:** the owner's answer of 2026-12-21; commits 62bb817 and ffc4ef6, release v3.1.1.

## DEC-33 (2026-12-21): A remote proof checks where its command pushed

- **Decided:** The script lists the branches and tags of origin before and after the project's command. The commit on a main branch, on a tag or on a branch outside the yes makes the proof fail, and it stays failed until the owner takes the commit off.
- **Why:** A push to the main branch is public at once and can start a deploy.
- **Rejected:** The rule as text only, and a git hook that stops the push (more complicated, and it replaces the project's own hooks).
- **Evidence:** the owner's answer of 2026-12-21; commits 0f14c4c, 5314068 and d6c4381, release v3.1.1.

## DEC-32 (2026-12-21): A question worker runs only git commands that read

- **Decided:** The mod denies each other git command of a question worker, and the denial names the allowed ones.
- **Why:** The worker reads the owner's own folder, where a stash or a checkout changes the owner's work.
- **Rejected:** A full sandbox, and a copy of the checkout for each question. Other shell writes stay a known limit.
- **Evidence:** the owner's answer of 2026-12-21; commits f3bfb44, 976a31e and 5d7b3f2, release v3.1.1.

## DEC-31 (2026-12-21): A read that fails deletes and overwrites nothing

- **Decided:** A damaged run record stops the command and stays as it is. A task's worktree goes after a merge, a push or a draft pull request only when git says that it is clean. Discard still removes everything.
- **Why:** A record read as empty lost the run's clock. A git status that failed read as clean, and the forced remove deleted files that nobody had committed.
- **Rejected:** To remove a delivered task's worktree whatever it holds (the form since v2.0.0).
- **Evidence:** the owner's answers of 2026-12-21; commits cbfe683 and f3bfb44, release v3.1.1.

## DEC-30 (2026-12-21): The full test can run on CI, as a remote proof

- **Decided:** A project can name its own command that tests one commit on CI. The controller starts it at each stop, beside the work. It pushes only to a test branch, on the owner's yes for the run or a standing yes for one repo on one host.
- **Why:** A full check can take long, and with the proof nobody waits for it. A repo can move to a new owner, so a yes names the host and the repo.
- **Rejected:** KISS writes no CI workflow: the project owns the command. A yes with no host is refused.
- **Evidence:** (inferred: commits 914f10b and 1fcbe0c, release v3.1.0, skills/kiss-harness/references/remote-proof.md:3-14, skills/kiss-harness/scripts/proof.py:136-159)

## DEC-29 (2026-12-21): Review copies are git worktrees

- **Decided:** The reviewer, the recheck and each mutant work in a detached git worktree in the scratch folder, and git removes it after.
- **Why:** A copy that git knows is a copy that git can remove.
- **Rejected:** A clone for every project (the form since v2.3.0). It stays as an option for a project whose tests change git state.
- **Evidence:** (inferred: commits ec2ee22 and 8d3a811, release v3.1.0, skills/kiss-harness/scripts/prompt.py:89-100, skills/kiss-harness/templates/project.md:24-26)

## DEC-28 (2026-12-21): "Ready" means committed and checked

- **Decided:** The host of kiss-mini reads the worktree's git status and compares the report with the acceptance checks before it accepts "ready". What is missing goes back to the worker once.
- **Why:** A report that says ready can hide work that nobody would see.
- **Rejected:** To pass on the worker's word as it is.
- **Evidence:** (inferred: commit 618d7e1, release v3.1.0, mods/kiss-mini/register.tsx:533-557)

## DEC-27 (2026-12-21): The close and the clock have their own pages

- **Decided:** Step 10 of a run moved to close.md, and the pause and the clock moved to clock.md, word for word. The skill keeps one line for each.
- **Why:** The message of the release asks for a shorter harness skill. The controller opens the close page only when it gets there.
- **Rejected:** One long skill file.
- **Evidence:** (inferred: commits ca976a3 and 18d7dfe, release v3.1.0, skills/kiss-harness/SKILL.md:194, 199)

## DEC-26 (2026-12-07): Documents are Markdown in the repo, and a PDF is a copy

- **Decided:** The new skill kiss-docs writes the brief, the functional specification and the design doc as Markdown. A PDF is made only on request. A page that describes an existing product cites its evidence, and a script checks each cited line.
- **Why:** People and AI agents read the same page. A fact with a citation can be checked again after the code changes.
- **Rejected:** The history shows no other option.
- **Evidence:** (inferred: commits 27fdf95, d5579da and 7286c73, release v3.0.0, skills/kiss-docs/SKILL.md:10-13, skills/kiss-docs/scripts/cite.py:2-3)

## DEC-25 (2026-12-01): Claude Code installs ponytail and Matt Pocock's skills with KISS

- **Decided:** Both plugins are optional dependencies of the Claude Code plugin.
- **Why:** One install brings all three. KISS still installs when their marketplaces are not known.
- **Rejected:** A list of required tools that each user installs (the form since v1.0.0-Release-Candidate).
- **Evidence:** (inferred: commits e34418c and 9d02d18, release v2.5.0, .claude-plugin/plugin.json:28-31, .claude-plugin/marketplace.json:14-17, README.md:209-211)

## DEC-24 (2026-12-01): The full check starts after every agent stopped

- **Decided:** The controller runs the full check at the close, after every agent stopped and the last recheck has nothing to fix. The scripts warn about a ticket or a fix list that orders it from the implementer, who builds at most 3 tickets per turn.
- **Why:** On a shared test container a reviewer's work makes timing tests fail, and a later fix makes the check run again.
- **Rejected:** A full check beside a review or a recheck. That only the controller runs it is older: it holds since v1.0.0-alpha.1.
- **Evidence:** (inferred: commits 3efb587 and d408885, releases v2.4.0 and v2.5.0, skills/kiss-harness/references/close.md:12-15, skills/kiss-harness/templates/implementer.md:18)

## DEC-23 (2026-11-23): Side tasks live in the repo's .kiss folder

- **Decided:** A worker's worktree goes to `<repo>/.kiss/worktrees/`. Since v3.1.0 its task folder goes to `<repo>/.kiss/mini/`.
- **Why:** A restart keeps them.
- **Rejected:** The system's temporary folder. It stays only for a task in no repository.
- **Evidence:** (inferred: commits 6d0e62b and 383165c, releases v2.4.0 and v3.1.0, skills/kiss-mini/references/handoff.md:3-7)

## DEC-22 (2026-11-08): Claude Code gets the CodeGraph rule in its own file

- **Decided:** Setup writes the rule to `~/.claude/rules/kiss.md` and leaves the user's CLAUDE.md alone. The other three agents keep a section in their instructions file.
- **Why:** A later update changes only that one file, and the user's own lines stay out of it.
- **Rejected:** A section in CLAUDE.md (the form since v1.0.0-alpha.1). An old section is moved, after a backup.
- **Evidence:** (inferred: commit df42c17, release v2.3.0, skills/kiss-doctor/scripts/doctor.py:579-592, README.md:255-258)

## DEC-21 (2026-11-06): A run merges beside the main checkout, on evidence at HEAD

- **Decided:** The merge is built in a temporary worktree, and main moves to it by a fast-forward only. The metrics line is refused with no passed full check at HEAD.
- **Why:** Another session can use the main checkout. A failure leaves main on a tested commit.
- **Rejected:** A full check before the docs step, and a merge with no rule for where it is built.
- **Evidence:** (inferred: commit 67ce6cc, release v2.2.0, skills/kiss-harness/references/close.md:47-57, 71-73, skills/kiss-harness/scripts/metrics.py:624-646)

## DEC-20 (2026-11-04): The mod keeps a worker inside its worktree

- **Decided:** The mod denies a code worker's file write, and its git command that writes, outside its own worktree. When the guard fails, it denies.
- **Why:** A rule in the brief alone does not stop a wrong command.
- **Rejected:** The rule only as text in the hand-off page.
- **Evidence:** (inferred: commit 40cf967, release v2.1.1, mods/kiss-mini/register.tsx:1172-1191)

## DEC-19 (2026-11-04): A script checks the callers of each changed function

- **Decided:** `cgcallers` puts CodeGraph's callers beside a word search. `callcheck.py` runs it on each function that a diff removes, renames or re-signs.
- **Why:** CodeGraph's caller list misses some calls, so "0 callers" proves nothing.
- **Rejected:** To trust the caller list alone.
- **Evidence:** (inferred: commits 0b7b364 and 5d20c24, release v2.1.0, rules/codegraph.md:26-29, skills/kiss-harness/scripts/callcheck.py:2-13)

## DEC-18 (2026-11-04): A short CodeGraph rule, and a seed file for each subagent

- **Decided:** The rule for all agents became a short one. Each ticket and each side task starts with a seed file of CodeGraph output, and its brief only points to it.
- **Why:** A subagent ignores a line that only says "use CodeGraph".
- **Rejected:** The first long form of the rule, and briefs that held the seed's text.
- **Evidence:** (inferred: commits 38bc3f8 and 0074afd, releases v2.0.2 and v2.1.0, rules/codegraph.md:18-34, skills/kiss-harness/scripts/briefs.py:7-10)

## DEC-17 (2026-11-04): A smaller review loop

- **Decided:** At most 2 fix rounds per review and 3 per run. The controller sorts the findings itself. The reviewer rechecks in the product only critical, high or reproduced findings.
- **Why:** The commit says that the loop "leans by evidence": a fix names the test that failed before and passes now.
- **Rejected:** 3 rounds for one review, a subagent that sorts, and a recheck of every finding.
- **Evidence:** (inferred: commits 053415d and 1b2beea, releases v2.0.2 and v2.1.0, skills/kiss-harness/SKILL.md:165-168, 176-193)

## DEC-16 (2026-11-03): KISS installs only from a plan the owner approved

- **Decided:** `kiss-doctor setup` prints a numbered plan with each command and its source. It runs only the items the owner picks, one at a time.
- **Why:** The owner sees each command before it runs.
- **Rejected:** To install nothing and only report (the form in v1.0.1).
- **Evidence:** (inferred: commits 399adb0, fc3a173 and 30d2047, release v2.0.2, skills/kiss-doctor/scripts/doctor.py:748-786, skills/kiss-doctor/SKILL.md:10-11)

## DEC-15 (2026-11-03): kiss-mini-agent becomes kiss-mini

- **Decided:** The skill, the mod and the command have one name, `/kiss-mini`.
- **Why:** One name for one feature. Claude Code refuses a mod command with the name of the plugin's own skill, so the mod answers the skill's command.
- **Rejected:** An alias for the old `/mini`.
- **Evidence:** (inferred: commit 599688f, release v2.0.0, mods/kiss-mini/register.tsx:1002-1003)

## DEC-14 (2026-11-03): The feedback mode is a switch in code

- **Decided:** With `KISS_FEEDBACK=1` a script prints the feedback step. With any other value the step does not exist.
- **Why:** The run makes no feedback call when the mode is off.
- **Rejected:** A step in each skill that told the agent to read the variable itself.
- **Evidence:** (inferred: commits cc036a5 and e8d0e87, release v2.0.0, rules/feedback.py:20-28, rules/feedback.md:3-4)

## DEC-13 (2026-11-03): The check of upstream sources is the owner's tool

- **Decided:** `kiss-check-update` compares each source that KISS calls or copies with its latest release. It lives outside the plugin.
- **Why:** KISS must follow its sources, but a user does not need the tool.
- **Rejected:** To ship it with the other skills.
- **Evidence:** (inferred: commit 0376c77, release v2.0.0, .claude/skills/kiss-check-update/SKILL.md:8-13, README.md:37-38)

## DEC-12 (2026-11-03): The license is Apache-2.0

- **Decided:** From v2.0.0 KISS has the Apache License 2.0 with a NOTICE file. Releases up to v1.0.1 stay under the MIT License.
- **Why:** Every copy and every derivative must keep the author's credit.
- **Rejected:** The MIT License.
- **Evidence:** (inferred: commit 783cfb0, release v2.0.0, NOTICE:5-8, README.md:346-347)

## DEC-11 (2026-11-03): A guard that protects data is a script

- **Decided:** The checks before a write to an agent's memory moved from the skill text into `guard.py`, with a selftest.
- **Why:** The model never has to type or remember the check.
- **Rejected:** Check steps that the model follows by hand.
- **Evidence:** (inferred: commit 898543b, release v2.0.0, skills/kiss-dream/scripts/guard.py:98-107, README.md:59-60)

## DEC-10 (2026-11-03): kiss-tidy-up-memory becomes kiss-dream

- **Decided:** The skill has a new name, a done line for each step and a guard against a second writer. "Tidy up memory" still starts it.
- **Why:** The history gives no reason for the name. The skill text sets it apart from Claude Code's own auto-dream.
- **Rejected:** The old name.
- **Evidence:** (inferred: commit eeaa212, release v2.0.0, skills/kiss-dream/SKILL.md:9-13)

## DEC-9 (2026-11-02): Each project owns a copy of its docs gate

- **Decided:** kiss-housekeeping cleans a repo's docs and installs its check as `tools/check_docs.py` in that repo.
- **Why:** The path into the plugin changes with each version.
- **Rejected:** A test that calls the check inside the plugin.
- **Evidence:** (inferred: commit 5c4d80f, release v2.0.0, skills/kiss-housekeeping/SKILL.md:84-86)

## DEC-8 (2026-11-02): Only the owner's press delivers a side task

- **Decided:** Merge, Push, Draft PR and Discard are buttons in the `/kiss-mini` pane.
- **Why:** The act that changes a branch or a remote stays with a person.
- **Rejected:** A command, a message or a tool that delivers.
- **Evidence:** (inferred: commit e91982a, release v2.0.0, mods/kiss-mini/register.tsx:818, 1191)

## DEC-7 (2026-11-02): Side tasks run in a background host

- **Decided:** On Claude Code a mod sends a side task to one background session, the host, which starts a worker for it. The host's own model stays idle. Other agents start the worker from the skill.
- **Why:** A side task takes no context from the controller or the implementer.
- **Rejected:** The history shows no other option.
- **Evidence:** (inferred: commits b784c88, c694b77 and ea4b5a3, release v2.0.0, skills/kiss-harness/references/side-tasks.md:3-9, mods/kiss-mini/register.tsx:776-789, 1124-1134)

## DEC-6 (2026-11-02): Decisions have a number, gates have a name

- **Decided:** Only a choice that is costly to undo is a numbered question. A gate asks for a go with its evidence. Routine steps are done, not asked.
- **Why:** The cost to undo sorts each question.
- **Rejected:** The question label of the `grilling` skill (`Q<n>`), and a question for a choice that is cheap to undo.
- **Evidence:** (inferred: commit 0b31c5f, release v1.0.1, skills/kiss-harness/SKILL.md:205-222)

## DEC-5 (2026-10-30): Call a skill, and copy only the rules of one the model cannot call

- **Decided:** KISS calls Matt Pocock's skills and ponytail at the step where they fit. It adapts the rules of the skills that only a user can start, with their license.
- **Why:** A run works the same when such a skill is not installed.
- **Rejected:** His `code-review` in a run: the reviewer and `ponytail-review` cover it.
- **Evidence:** (inferred: commits b96d850 and 69efca6, release v1.0.0-alpha.3, skills/kiss-harness/references/spec-and-tickets.md:3-5, THIRD_PARTY_NOTICES.md:3-12, README.md:32-34)

## DEC-4 (2026-10-30): CodeGraph first, by one rule for every agent

- **Decided:** KISS ships one CodeGraph rule. An agent asks CodeGraph for every code question and before every edit, and searches the text only for a literal, a count or a file that CodeGraph does not index.
- **Why:** The history gives no reason. The README names the aim: no missed caller.
- **Rejected:** A text search for a definition.
- **Evidence:** (inferred: commit a662db6, release v1.0.0-alpha.1, rules/codegraph.md:18-24, README.md:46-49)

## DEC-3 (2026-10-30): One plugin for four agents

- **Decided:** Claude Code, Codex, Gemini CLI and Antigravity read the same `skills/` folder. Each has its own manifest.
- **Why:** The history gives no reason.
- **Rejected:** A plugin for Codex only (the April version).
- **Evidence:** (inferred: commit a662db6, release v1.0.0-alpha.1, skills/kiss-harness/references/agents.md:3-12, .codex-plugin/plugin.json:19)

## DEC-2 (2026-10-30): One implementer and one reviewer

- **Decided:** One subagent builds all tickets, one at a time. One reviewer uses the running product. Each fix goes back to the same implementer.
- **Why:** Fewer tokens, and a fix goes to the agent that has the context.
- **Rejected:** One agent per ticket.
- **Evidence:** (inferred: commit a662db6, release v1.0.0-alpha.1, README.md:42-45, skills/kiss-harness/SKILL.md:9-11, 226-228)

## DEC-1 (2026-10-30): KISS becomes a workflow harness

- **Decided:** The harness and the memory tidy-up replace the first plugin.
- **Why:** The history gives no reason.
- **Rejected:** The April plugin: one read-only skill for Codex that explained a project with graphs and tables.
- **Evidence:** (inferred: commits eca35b2 and a662db6, release v1.0.0-alpha.1)
