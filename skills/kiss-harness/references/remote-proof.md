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
  gives no answer (GitHub sends a push on to a new owner). An ssh alias counts as its real host (`ssh -G`): name that one. The main branch, a tag
  and a release always ask, whatever this line says. A note goes after the value, in parentheses.

## The offer (once for each project)

Make it when the facts file has no `Remote proof:` line, the repo has a CI workflow, and the full check takes more than
10 minutes or a heavy test cannot run beside another one on this computer: before the first run by hand, else
`tickets.py plan` prints it for the tickets gate. Ask one question with three answers, in this order:

1. **Yes, always** (recommended): write `Remote proof:` with the command and `Remote pushes: standing yes for
   <host>/<owner/name> <branch pattern>`. Always covers only that repo and that branch pattern: the main branch, a tag
   and a release still ask.
2. **Yes, with a question at each run's tickets gate:** write `Remote proof:` with the command and `Remote pushes: ask`.
3. **No:** write `Remote proof: none (owner declined)`.

Say the cost in machine minutes (parts x minutes x
proofs; 5 parts of 11 minutes are 55 machine minutes for each proof), who can see the pushed commits (a public repo
shows work that nobody reviewed yet), and what stays on the computer: the test of each ticket itself and the browser
check of the reviewer.

You write the answer into the facts file. A yes needs the project's command. Without a standing yes, each run still
needs the owner's yes to its push at its tickets gate.

## In a run

1. **The yes:** when the line says `ask`, or names another repo than origin, the tickets gate asks: "Remote proofs push this
   run's commits to a test branch of <host>/<owner/name>: yes?" On a yes, run `python3 -I "$HB/scripts/proof.py" R --yes`. On a no,
   start no proof in this run.
2. **When:** one proof at each stop of the implementer and one after each fix round, at W's HEAD: `python3 -I
   "$HB/scripts/proof.py" R <the full sha of HEAD>`, in the background, outside a sandbox that blocks the network
   (Claude Code with a shell that has no `run_in_background`: a short timeout on the call moves it to the background).
   Send the next tickets at once. You start it; the implementer never pushes.
3. **The result** is one line in `R/decisions.md`, which only the script writes: `Remote proof at <sha>: open` (`; already on <names>`
   after it, and after a `could not run`, when a branch or tag that no yes covers held the commit before the command), then `pass`,
   `fail` or `could not run: <why>`. The script lists origin's branches and tags before and after the command, also when the
   command failed or ran out of time. It sees a wrong push at the end; it does not stop it, and it does not see a push that the
   command took back.
   - `fail`: read the command's output, and put the failed tests as a fix-now line in the next message to the implementer.
   - `fail: the command pushed this commit to <branch or tag>, which no yes covers`: the commit is on a main branch, on a tag, or
     on a branch outside the standing yes's pattern (a yes for the run covers any branch but the main ones), and was not there
     before. Tell the owner at once, with the name. The owner decides how to undo it; you remove nothing on origin. Start no
     other proof until the project's command is corrected. A new proof of that commit gives this failure again while the commit is
     still there; once the owner has taken it off, the command's own result counts. The script cannot see who pushed: after a
     `could not run` or a stopped proof of this commit, another person's push, or one that an older yes covered, gives the same line. Ask the owner first then.
   - `could not run`: tell the owner in one line. It is no pass and no skip. When the project's command is at fault, its
     correction is a fix-now line. Start the next proof as usual, or one of the same commit when the cause is gone (CI had no
     free computer). After two in a row (or two of one commit with no stopped proof between), or when origin did not list its branches after the command, the script
     starts no more proofs in this run, and the close runs the local full check. Never run the project's command by hand in its place: nothing
     then checks what it pushed. A new proof of that commit reads from the line what held the commit before: keep the line as it is.
   - No line, and the script says "refused" (exit 2): no proof ran (also when origin does not list its branches before the command). Tell the owner the reason in one line. When no yes of the
     owner lifts it, the close runs the local full check.
   - `open` with no proof that runs (it was stopped): run the same command again; the new result replaces the line. The open line
     says what was there before the stopped command, so a wrong push of that command makes the new result `fail`: keep the line as it is.
4. **No recheck result, full check or merge gate passes** while a proof is open, or failed at W's HEAD: wait for it, or fix the
   failed test, and the new commit gets its own proof or full check. `metrics.py --record` refuses then too. Only when the
   script starts no more proofs does a local `Full check at <sha>: pass` written below the failed line at the same commit
   clear it.
5. **The full check of the close** (10.2) is a proof at W's HEAD only when the owner gave the yes and the script does
   not refuse; else it is the local full check. Start a proof when HEAD has none (it may run
   beside a review), and wait for its `pass`. Compare the number of tests in the command's output with the last local full
   check: fewer tests are named to the owner before the pass is written. Then write `Full check at <sha>: pass (remote
   proof)`: `metrics.py --record` accepts that line only with the `Remote proof at <sha>: pass` line.
