# The remote proof (a project with a slow full check)

The project's own command tests one commit on CI, beside the work: nobody waits for it. The facts file turns it on with two
Run lines; with no `Remote proof:` line, nothing on this page holds.

- `Remote proof:`, then the command in backticks: the script runs `<command> <the full sha>` in W, with no shell. The command puts that commit
  on a test branch, waits for CI, and exits 0 only when every part passed, 1 when a test failed, any other number when it
  cannot tell. It never pushes to the main branch, and never pushes a tag or a release. KISS writes no CI workflow: the
  project owns the command and what it starts ([traps.md](traps.md) has the traps of a CI test).
- `Remote pushes: ask` (or no line): one yes of the owner per run, at the tickets gate. `standing yes for
  <host>/<owner/name> <branch pattern>` (for example `github.com/me/app kiss-ci/*`; `local` is the host of a path): no ask while
  origin is that repo; a repo that moved to another host, owner or name asks again, and so does one on github.com while `gh`
  gives no answer (GitHub sends a push on to a new owner). The main branch, a tag
  and a release always ask, whatever this line says.

## The offer (once, before the first run)

When the full check takes more than 10 minutes and the repo has a CI service, ask the owner once: a remote proof, yes or no?
Say the cost in machine minutes (parts x minutes x proofs; 5 parts of 11 minutes are 55 machine minutes for each proof),
and who can see the pushed commits (a public repo shows work that nobody reviewed yet). A yes needs the project's command
and the `Remote pushes:` choice. A no goes into the facts file as `Remote proof: none (owner declined)`.

## In a run

1. **The yes:** when the line says `ask`, or names another repo than origin, the tickets gate asks: "Remote proofs push this
   run's commits to a test branch of <host>/<owner/name>: yes?" On a yes, run `python3 -I "$HB/scripts/proof.py" R --yes`. On a no,
   start no proof in this run.
2. **When:** one proof at each stop of the implementer and one after each fix round, at W's HEAD: `python3 -I
   "$HB/scripts/proof.py" R <the full sha of HEAD>`, in the background, outside a sandbox that blocks the network. Send the
   next tickets at once. You start it; the implementer never pushes.
3. **The result** is one line in `R/decisions.md`, which only the script writes: `Remote proof at <sha>: open`, then `pass`,
   `fail` or `could not run: <why>`.
   - `fail`: read the command's output, and put the failed tests as a fix-now line in the next message to the implementer.
   - `could not run`: tell the owner in one line. It is no pass and no skip: the script starts no more proofs in this run, and
     the close runs the local full check.
   - `open` with no proof that runs (it was stopped): run the same command again; the new result replaces the line.
4. **No recheck result, full check or merge gate passes** while a proof is open, or failed at W's HEAD: wait for it, or fix it.
   `metrics.py --record` refuses then too.
5. **The full check of the close** (10.2) is a proof at W's HEAD when none of the run's proofs says `could not run`: start one
   when HEAD has none, wait for its `pass`, and write `Full check at <sha>: pass (remote proof)`. It may run beside a review.
   Else run the local full check.
