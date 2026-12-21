# The pause and the clock

**The pause:** on the owner's "pause", stop the subagent, and write `## Pause <time>` into `R/decisions.md`: HEAD,
`git -C W status`, the open tickets, the next exact command and the elapsed time. The clock stops. On "resume",
run `prompt.py wait R <the pause's seconds>`, then continue the same agent (the handoff of
[agents.md](agents.md) when it cannot be reached). An API or billing error that stops the agents is an owner-side pause: write `## Stop <time>` with the last write
time of W as the clock's end, and resume as after a pause. A move to another session is a pause: pause
in the old one, resume in the new one. After a crash or a session restart, run `git -C W status` first, and name each
uncommitted file in the continue or handoff message, so the agent commits it or sets it aside.

**The clock:** the budget is the owner's when the owner set one, else 10 minutes x the sum of the ticket weights
plus 2 hours for the reviews and fix rounds, plus three times the facts file's `Full check time:` (the close and two fix rounds). A budget the owner sets at a
gate goes into the run once: `prompt.py budget R <seconds>` (or `BUDGET=<s>` in `start`); every later prompt,
`tickets.py continue` and `metrics.py --record` read it, so never type it into a message. Put "Time: elapsed
Ns of a Ms budget." in each message to a subagent: `prompt.py` computes it as now minus the start that `prompt.py start`
wrote in `R/run.json`, minus the owner waits (an `ELAPSED=<s>` value still wins), and adds that an agent past the budget finishes its step
and reports. Past the budget, a gate comes before the
next round; the owner's new budget at that gate goes in with `prompt.py budget R <seconds>`. The time the owner takes to answer a gate or a decision is off the clock: after each answer, run `prompt.py
wait R <the seconds it took>`, also for an answer before `prompt.py start` (it goes to `PRE_WAITS`, already outside the
clock); the metrics line's owner wait counts both.
