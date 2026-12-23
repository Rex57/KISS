# The pause and the clock

**The pause:** on the owner's "pause", stop the subagent, and write `## Pause <time>` into `R/decisions.md`: HEAD,
`git -C W status`, the status of each scratch copy under SCR (a stopped agent can leave a mutant in one), the open
tickets, the next exact command and the elapsed time. With two implementers, stop both, and write the HEAD and the status
of W2 too. The clock stops. On "resume", run
`prompt.py wait R <the pause's seconds>`, then continue the same agent (the handoff of [agents.md](agents.md) when it
cannot be reached). A full check, a review or a recheck that the pause stopped gives no result: run or send it again
whole, and count it once.

- **An owner-side stop** is an API or billing error that stops the agents, or a local service that only the owner can
  restart: write `## Stop <time>` with the last write time of W (with two implementers, the later one of W and W2) as
  the clock's end, and resume as after a pause.
- **A move to another session** is a pause in the old one and a resume in the new one.
- **After a crash or a session restart,** run `git -C W status` first, and name each uncommitted file in the continue or
  handoff message, so the agent commits it or sets it aside. With two implementers, run it in W and in W2, and name each
  file to the implementer whose worktree holds it.

**The clock:** the time the owner takes to answer a gate or a decision is off the clock. After each answer, run
`prompt.py wait R <the seconds it took>`. Record the waits before the start before you run `prompt.py start`: after it, they
count as waits inside the clock, and the elapsed time reads too low.

**The budget** is the owner's when the owner set one (`BUDGET=<s>` in `start`), else `prompt.py` computes it from the ticket
weights and the facts file's `Full check time:`. The scripts put the elapsed time and the budget into each prompt and
continue message, so never type them. Past the budget, a gate comes before the next round; the owner's new budget goes
in once with `prompt.py budget R <seconds>`. An owner who answers a gate but not its budget question: do only the close (no
new round), and ask the budget again in the next message.
