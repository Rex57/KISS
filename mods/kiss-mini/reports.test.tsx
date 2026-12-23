// kiss-mini: question tasks, merged tasks, briefs, waiting and report checks.
import { expect } from 'claude-code/testing'
import { NOW, ID, type Opts, world, status, pin, PANE, WT, READY, ready, git, ONLY, worker, call, ended, rmRuns, entry, RUN, discard, LOCKED, HANDOFF_BRIEF, handoff, reported, tools, working, asks, turnEnds, started, other, seedHosts, ONLY_READS, asking, BEHIND, BAD_INDEX, LISTED, removed, PRESS, NO_BRANCH, codeTask, EXCLUDE, WAITING, ANSWER_LINE, keptLine, removes, daysLater, UNLINKED, LAST, mergedThenDeleted, toWorker, toSender, CHECKS, SHOWN, test } from './world'

test('a question worker\'s git command that is no read is denied, also behind a cd, in bash -c and with -C; the denial names what it may run', async ($, on) => {
  const { ran } = await asking($, on)
  for (const verb of ['stash', 'checkout main', 'commit -m x', 'reset --hard', 'branch -D x']) {
    for (const command of [`git ${verb}`, `cd /repo/sub && git ${verb}`, `bash -c "git ${verb}"`, `git -C /repo ${verb}`, `grep -q x a || git ${verb}`, `ls | xargs git ${verb}`]) {
      expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain(ONLY_READS)
    }
  }
  for (const command of ['git push origin x', 'git worktree remove /repo/x', 'git diff --output=/repo/x', 'git add a.py']) {
    expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain(ONLY_READS)
  }
  // Monitor runs a shell command too.
  expect(JSON.stringify(await call($, 'Monitor', { description: 'watch', command: 'git stash' }))).toContain(ONLY_READS)
  expect(ran).toEqual([])
})

test('a question worker\'s git reads, its commands with no git and those that only name git run as before', async ($, on) => {
  const { ran } = await asking($, on)
  const allowed = ['git status', 'git log -3', 'git diff main', 'git show HEAD', 'git blame a.py', 'git -C /repo log', 'cd /repo/sub && git log', 'bash -c "git log"',
    'pytest -q', 'ls -la', 'git --version', 'rg -n "git stash" src', 'grep -rn git src', 'if rg git docs; then ls .git hooks; fi', 'echo git stash', 'codegraph explore -p "$PWD" git stash',
    'find . -name git -type d', 'sed -n 1,20p docs/git README.md', 'diff a/git b/git', 'for d in git hooks; do ls $d; done', 'pytest tests/git tests/x',
    'LC_ALL=C grep -rn git src', '>&2 echo git stash', '2>/dev/null ls git hooks', 'x=$(date); ls git hooks', 'case git in git) echo git stash;; esac',
    'while read l; do echo git $l; done', '{ time ls git hooks; }', 'git log 2>&1 | head', 'git log >| out.txt',
    'git log>x', 'git log>|x', 'git log>&2', 'git diff a<b', 'grep>x -rn git src', '2>&1 ls git hooks']
  for (const command of allowed) await call($, 'Bash', { command })
  await call($, 'Monitor', { description: 'watch', command: 'tail -f build.log' })
  expect(ran).toEqual([...allowed, 'tail -f build.log'])
})

test('a git command behind a word that names a reader is denied, for a question and for a code worker', async ($, on) => {
  const { ran } = await asking($, on)
  for (const command of BEHIND) expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain(ONLY_READS)
  expect(ran).toEqual([])
})

test('a code worker\'s git command in the sender\'s checkout is denied behind a word that names a reader', async ($, on) => {
  const { ran } = await worker($, on)
  for (const command of BEHIND.map(c => c.replace('git ', 'git -C /repo '))) expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain(ONLY)
  expect(ran).toEqual([])
})

test('an error inside the guard denies a question worker\'s git write; its git read still runs', async ($, on) => {
  const { w, ran } = await asking($, on)
  w.storeDown = true
  for (const command of ['git stash', 'git -C /repo commit -m x', 'cd /repo && git checkout main']) {
    expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain('its guard failed')
  }
  expect(JSON.stringify(await call($, 'Monitor', { description: 'watch', command: 'git stash' }))).toContain('its guard failed')
  await call($, 'Bash', { command: 'git log' })
  expect(ran).toEqual(['git log'])
})

// A mod test can read no file: prompt.py's selftest compares these words with the worker's rules page (handoff.md).
test('a question\'s brief, asked by the owner or handed off, names the git commands it may run', async ($, on) => {
  const { w } = await asking($, on)
  expect(w.spawned[0]?.prompt).toContain(`\nGit: ${ONLY_READS}\n`)
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'question', title: 'why', brief: 'Summary: why?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(w.spawned[1]?.prompt).toContain(`\nGit: ${ONLY_READS}\n`)
})

test('a ready task with no commit is not taken as merged', async ($, on) => {
  const w = world(on)
  w.ahead = 0
  await ready($, w)
  w.merged = true
  await w.clock.advance(60_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('ready')
  expect(git(w).some(line => line.includes('worktree remove'))).toBe(false)
})

test('a merged task whose worktree has uncommitted changes ends done and keeps the worktree, with a toast', async ($, on) => {
  const w = world(on)
  await ready($, w)
  w.merged = true
  w.dirty = ' M calc.py\n'
  await w.clock.advance(60_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('done')
  expect(w.store[`kiss-mini/task/${ID}`].worktree).toBe(WT)
  expect(git(w).some(line => line.includes('worktree remove'))).toBe(false)
  expect(w.toasts.at(-1)).toContain(`uncommitted changes: ${WT}`)
})

for (const [name, fails, hangs] of [
  ['fails while git still lists it', { 'status --porcelain': BAD_INDEX }, []],
  ['fails, and so does the worktree list', { 'status --porcelain': BAD_INDEX, 'worktree list': { stderr: 'fatal: not a git repository (or any of the parent directories): .git\n', exitCode: 128 } }, []],
  ['times out while git still lists it', {}, ['status --porcelain']],
] as [string, NonNullable<Opts['fail']>, string[]][]) {
  test(`a merged task whose git status ${name} ends done and keeps its worktree; the toast and the message say why and where`, async ($, on) => {
    const fail: NonNullable<Opts['fail']> = {}
    const hang: string[] = []
    const w = world(on, { fail, hang })
    await handoff($, w, true)
    const before = w.sent.length
    w.worktrees = LISTED
    Object.assign(fail, fails)
    hang.push(...hangs)
    w.merged = true
    await w.clock.advance(60_000)
    expect([entry(w, ID).state, entry(w, ID).delivered, entry(w, ID).worktree]).toEqual(['done', 'merge', WT])
    expect(removed(w)).toBe(false)
    const said = `kiss-mini ${ID}: merged into kiss-run; worktree kept, git could not read it: ${WT}; branch mini/${ID} at 2eb2a3bec534f111af6b4a868fbfe2143848cac5`
    expect(w.toasts.filter(t => t.includes('merged into'))).toEqual([said])
    expect(w.sent.slice(before)).toEqual([{ to: 's1', text: said }])
  })
}

// `git -C <main> worktree remove --force <a worktree whose .git file names another worktree>`, as real git answers it; its status works.
test('a merged task with a clean worktree whose remove fails keeps it; the toast and the message say that and where', async ($, on) => {
  const w = world(on, { fail: { 'worktree remove': { stderr: `fatal: validation failed, cannot remove working tree: '${WT}' does not point back to '.git/worktrees/mini-${ID}'\n`, exitCode: 128 } } })
  await handoff($, w, true)
  const before = w.sent.length
  w.worktrees = LISTED
  w.merged = true
  await w.clock.advance(60_000)
  expect([entry(w, ID).state, entry(w, ID).worktree, removed(w)]).toEqual(['done', WT, true])
  const said = `kiss-mini ${ID}: merged into kiss-run; worktree kept, git could not read it: ${WT}; branch mini/${ID} at 2eb2a3bec534f111af6b4a868fbfe2143848cac5`
  expect(w.toasts.filter(t => t.includes('merged into'))).toEqual([said])
  expect(w.sent.slice(before)).toEqual([{ to: 's1', text: said }])
})

test('a merged task whose git status fails and that a working worktree list no longer names forgets its worktree', async ($, on) => {
  const fail: NonNullable<Opts['fail']> = {}
  const w = world(on, { fail })
  await handoff($, w, false)
  fail['status --porcelain'] = BAD_INDEX
  w.merged = true
  await w.clock.advance(60_000)
  expect([entry(w, ID).state, entry(w, ID).worktree, removed(w)]).toEqual(['done', undefined, false])
})

for (const how of ['merge', 'push', 'pr'] as const) {
  for (const [name, dirty, why] of [['an uncommitted file', '?? notes.txt\n', 'it has uncommitted changes'], ['a git status that fails', '', 'git could not read it']] as const) {
    test(`a press on ${how} with ${name} in the worktree delivers and keeps the worktree; Discard then removes it`, async ($, on) => {
      const fail: NonNullable<Opts['fail']> = {}
      const w = world(on, { fail })
      await ready($, w)
      w.dirty = dirty
      w.worktrees = LISTED
      if (!dirty) fail['status --porcelain'] = BAD_INDEX
      const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
      await ui.press({ key: `${how}-${ID}` })
      expect(git(w)).toContain(`git -C /repo ${PRESS[how]}`)
      expect(w.runs.some(argv => argv[0] === 'gh')).toBe(how === 'pr')
      expect([entry(w, ID).state, entry(w, ID).delivered, entry(w, ID).worktree, removed(w)]).toEqual(['done', how, WT, false])
      expect(w.toasts.filter(t => t.includes('worktree kept'))).toEqual([`kiss-mini ${ID}: ${how} done; worktree kept, ${why}: ${WT}`])
      // The task is still there to Discard, which removes the worktree whatever it holds.
      await ui.press({ key: `discard-${ID}` })
      expect(git(w).slice(-2)).toEqual([`git -C /repo worktree remove --force ${WT}`, `git -C /repo branch -D mini/${ID}`])
      expect([entry(w, ID).delivered, entry(w, ID).worktree]).toEqual(['discard', undefined])
      await ui.unmount()
    })
  }
  for (const [name, dirty] of [['a clean worktree', ''], ['only the CodeGraph index in the worktree', '?? .codegraph/\n']] as const) {
    test(`a press on ${how} with ${name} removes it, after a look between the delivery and the remove`, async ($, on) => {
      const w = world(on)
      await ready($, w)
      w.dirty = dirty
      const before = git(w).length
      const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
      await ui.press({ key: `${how}-${ID}` })
      const ran = git(w).slice(before)
      expect(ran.slice(-3)).toEqual([`git -C /repo ${PRESS[how]}`, `git -C ${WT} status --porcelain --untracked-files=normal`, `git -C /repo worktree remove --force ${WT}`])
      expect([entry(w, ID).state, entry(w, ID).worktree]).toEqual(['done', undefined])
      expect(w.toasts.some(t => t.includes('worktree kept'))).toBe(false)
      await ui.unmount()
    })
  }
}

test('the live host takes over a ready task of a gone host, so its merge is seen', async ($, on) => {
  const t = { id: 'r1', kind: 'code', title: 'r', sender: 's0', cwd: '/repo', state: 'ready', started: NOW, host: 'gone', agentId: 'x', base: 'main', branch: 'mini/r1', worktree: '/tmp/r1', ahead: 1 }
  const w = world(on, { store: { 'kiss-mini/task/r1': t } })
  w.merged = true
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  await w.clock.advance(60_000)
  expect(w.store['kiss-mini/task/r1'].state).toBe('done')
})

test('an aborted turn with no answer is no report: the task waits for the orphan check', async ($, on) => {
  const w = world(on)
  tools(on)
  await working($, w)
  await $.turn.complete({ agentId: 'w1', reason: 'aborted', answer: '', durationMs: 1, isAborted: true, turnId: 't9' } as never)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('working')
})

test('a host whose beat is over 3 minutes old is not sent to: a new host starts', async ($, on) => {
  const w = world(on, { store: { 'kiss-mini/host': { sessionId: 'old', beat: NOW - 4 * 60_000 } } })
  w.session = 's9'
  const r = await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  expect(w.sent).toEqual([])
  expect(r.text).toContain('started a new host')
})

test('/kiss-mini --now skips the three checks; a plain /kiss-mini runs them', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: '--now fix it --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(w.spawned[0]?.prompt).toContain('Checks: skip (owner)')
  expect(w.spawned[0]?.prompt).toContain('# Mini task 1102-143005: fix it')
  await w.clock.advance(1_000)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(w.spawned[1]?.prompt).toContain('Checks: run')
})

test('with real-length paths a 400-character task keeps its first 200 characters in a brief of at most 1,500', async ($, on) => {
  const tmp = '/var/folders/x_/abcdefghijklmnopqrstuvwxyz01/T/'
  const cwd = pin('/home/someone/.cache/agent-501/-home-someone-Projects-Repo-SOMEAPP-0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/scratchpad/run1/repo-with-a-long-name')
  const w = world(on, { tmp, cwd })
  const text = `fix ${'the parser drops the last field '.repeat(12)}`.trim().slice(0, 400)
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: `${text} --base main` } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  const prompt = w.spawned[0]?.prompt ?? ''
  expect(prompt.length).toBeLessThanOrEqual(1500)
  expect(prompt).toContain(text.slice(0, 200))
})

test('when the paths leave under 200 characters for the task text, its first 200 characters still stay', async ($, on) => {
  const deep = '/very-long-folder-name-for-a-test-0123456789'.repeat(9)
  const w = world(on, { tmp: `/tmp${deep}/`, cwd: `/home/someone${deep}/repo` })
  const text = `fix ${'the parser drops the last field '.repeat(12)}`.trim().slice(0, 400)
  await $.session.start({ cwd: `/home/someone${deep}/repo`, surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: `${text} --base main` } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.spawned[0]?.prompt).toContain(text.slice(0, 200))
  expect(w.spawned[0]?.prompt).not.toContain(text.slice(0, 201))
})

test('in an indexed repo a code task\'s brief names W, the CodeGraph commands with -p and the seed file, within 1,500 characters', async ($, on) => {
  // A long cwd, so pin() has room to shorten it for a long checkout path; Linux's /tmp/ keeps the brief's budget. The
  // brief's task text keeps exactly its 200 characters here: the path is 33 characters shorter since the Bash line (D24).
  const tmp = '/tmp/'
  const cwd = pin('/home/someone/.cache/agent-501/-home-someone-Projects-Repo-SOMEAPP-0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/scratchpad/run1/notes-app-with-a-long-name-0123456789abcdefghijklmn')
  const w = world(on, { tmp, cwd, indexed: true })
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: `fix ${'the long bug text '.repeat(30)}`.trim() } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  const dir = `${cwd}/.kiss/mini/${ID}`
  const prompt = w.spawned[0]?.prompt ?? ''
  expect(prompt.length).toBeLessThanOrEqual(1500)
  const wt = `${cwd}/.kiss/worktrees/mini-${ID}`
  // The worktree sits in the checkout: the brief names it from the Checkout field, as the Bash line names <Worktree>.
  expect(prompt).toContain(`Worktree: <Checkout>/.kiss/worktrees/mini-${ID}\nTask folder: <Checkout>/.kiss/mini/${ID}\n`)
  expect(prompt).toContain('CodeGraph (no other cd): codegraph explore|node|callers -p "$PWD" <names>; codegraph sync -q "$PWD" after edits; seed: seed.md in the Task folder')
  // The worker starts in W, so "$PWD" in the line is W.
  expect(w.spawned[0]?.cwd).toBe(wt)
  expect(w.files[`${dir}/seed.md`]).toBe('SEED: calc.py add()\n')
  // The new worktree gets its own index before the seed reads it.
  const cg = w.runs.filter(a => a[0] === 'codegraph').map(a => a.slice(0, 4).join(' '))
  expect(cg).toEqual([`codegraph status -j ${cwd}`, `codegraph init ${wt}`, `codegraph explore -p ${wt}`])
})

test('with FORCE_COLOR set, `codegraph status -j` of the checkout gives the worker its seed, and the worktree\'s index starts with no -y and stdin closed', async ($, on) => {
  const w = world(on, { indexed: true, colour: true })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.files[`/repo/.kiss/mini/${ID}/seed.md`]).toBe('SEED: calc.py add()\n')
  expect(w.runs.filter(a => a[1] === 'init')).toEqual([['codegraph', 'init', WT]])
  expect(w.initStdin).toEqual([''])
})

test('a code task\'s brief names ponytail first, as handoff.md\'s rule on skills does', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.spawned[0]?.prompt).toContain(
    'Suggested skills: ponytail first, tdd, CodeGraph; pr for the pull request body')
})

test('a repo with no index gets no seed and no CodeGraph line; the task still starts', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  // the CodeGraph command line, not the word: the plugin's own path may hold "codegraph"
  expect(w.spawned[0]?.prompt).not.toMatch(/^CodeGraph |codegraph (explore|node|callers|sync)\b/m)
  expect(Object.keys(w.files).some(f => f.endsWith('seed.md'))).toBe(false)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('working')
})

test('with no codegraph on the machine the task starts with no seed and no error', async ($, on) => {
  const w = world(on, { hang: ['codegraph'] })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.spawned).toHaveLength(1)
  expect(Object.keys(w.files).some(f => f.endsWith('seed.md'))).toBe(false)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('working')
})

test('a question whose worker returns no answer ends failed: the worker returned no answer', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: ' \n', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await w.clock.advance(5_000)
  expect([w.store[`kiss-mini/task/${ID}`].state, w.store[`kiss-mini/task/${ID}`].report]).toEqual(['failed', 'the worker returned no answer'])
})

test('a slow seed does not count toward the 90 minutes of a code task', async ($, on) => {
  const w = world(on, { indexed: true, seedMs: 20 * 60_000 })
  tools(on)
  await working($, w)
  w.store[`kiss-mini/task/${ID}`].claimed -= 60 * 60_000                 // an hour of work, with no real advance (slow here)
  await w.clock.advance(15 * 60_000)
  expect(await status($)).toContain(`${ID} code working`)
  await w.clock.advance(16 * 60_000)
  expect(await status($)).toContain(`${ID} code failed: fix add so it returns the sum - timed out after 90 minutes`)
})

test('a merged task whose worktree holds only the new .codegraph/ index ends done, its worktree goes and its sender gets the merged message', async ($, on) => {
  const w = world(on)
  await handoff($, w, true)
  const before = w.sent.length
  w.merged = true
  w.dirty = '?? .codegraph/\n'
  await w.clock.advance(60_000)
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  expect([w.store[`kiss-mini/task/${ID}`].state, w.store[`kiss-mini/task/${ID}`].worktree]).toEqual(['done', undefined])
  expect(w.sent.slice(before)).toEqual([{ to: 's1', text: `kiss-mini ${ID}: merged into kiss-run; its worktree is removed; branch mini/${ID} at 2eb2a3bec534f111af6b4a868fbfe2143848cac5` }])
})

test('with status.showUntrackedFiles=all, a merged worktree whose only change is the .codegraph/ index still goes', async ($, on) => {
  const w = world(on)
  await ready($, w)
  w.merged = true
  w.dirty = '?? .codegraph/\n'
  w.dirtyAll = '?? .codegraph/.gitignore\n'
  await w.clock.advance(60_000)
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  expect([w.store[`kiss-mini/task/${ID}`].state, w.store[`kiss-mini/task/${ID}`].worktree]).toEqual(['done', undefined])
})

test('a merged task with a clean worktree: one toast and, with return set, one message to its sender with the branch and its last sha', async ($, on) => {
  const w = world(on)
  await handoff($, w, true)
  const before = w.sent.length
  w.merged = true
  await w.clock.advance(60_000)
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  const said = `kiss-mini ${ID}: merged into kiss-run; its worktree is removed; branch mini/${ID} at 2eb2a3bec534f111af6b4a868fbfe2143848cac5`
  expect(w.toasts.filter(t => t.includes('merged into'))).toEqual([said])
  expect(w.sent.slice(before)).toEqual([{ to: 's1', text: said }])
})

test('a merged task with a clean worktree and return off toasts and sends nothing', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const before = w.sent.length
  w.merged = true
  await w.clock.advance(60_000)
  expect(w.toasts.filter(t => t.includes('merged into main; its worktree is removed'))).toHaveLength(1)
  expect(w.sent.length).toBe(before)
})

test('a code answer with no Branch line is relayed with the task\'s branch and its commit count', async ($, on) => {
  const w = world(on)
  w.ahead = 2
  await handoff($, w, true, NO_BRANCH)
  const text = w.sent.filter(m => !m.text.startsWith('KISS-MINI task'))[0]?.text ?? ''
  expect(text.split('\n')).toContain(`Branch: mini/${ID} (2 commits)`)
  expect(text.split('\n')).toContain('Tests: pytest: 3 passed')
})

test('a code answer that says done with 2 commits is stored and relayed as ready', async ($, on) => {
  const w = world(on)
  w.ahead = 2
  await handoff($, w, true, NO_BRANCH.replace('State: ready', 'State: done'))
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('ready')
  expect(w.sent.filter(m => !m.text.startsWith('KISS-MINI task'))[0]?.text.split('\n')).toContain('State: ready')
})

test('an owner\'s code answer that says done with 2 commits is ready with its Merge button', async ($, on) => {
  const w = world(on)
  w.ahead = 2
  await ready($, w, READY.replace('State: ready', 'State: done'))
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('ready')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `merge-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('a code answer that says done with 0 commits stays done', async ($, on) => {
  const w = world(on)
  w.ahead = 0
  await ready($, w, READY.replace('State: ready', 'State: done'))
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('done')
})

test('a task started in a subfolder of an indexed repo still gets its seed', async ($, on) => {
  const w = world(on, { cwd: '/repo/pkg', top: '/repo', indexed: true })
  await $.session.start({ cwd: '/repo/pkg', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.files[`/repo/.kiss/mini/${ID}/seed.md`]).toBe('SEED: calc.py add()\n')
})

for (const cwd of ['/repo', '/repo/.kiss/worktrees/run9']) {
  test(`a code task from ${cwd} gets <main checkout>/.kiss/worktrees/mini-<id>, and T in <main checkout>/.kiss/mini/<id>`, async ($, on) => {
    const w = world(on, { cwd, common: '/repo' })
    await codeTask($, w, cwd)
    expect(git(w)).toContain(`git -C ${cwd} worktree add -b mini/${ID} ${WT} main`)
    expect([w.store[`kiss-mini/task/${ID}`].worktree, w.spawned.at(-1)?.cwd]).toEqual([WT, WT])
    expect(w.spawned.at(-1)?.prompt).toContain(`Task folder: ${cwd === '/repo' ? '<Checkout>' : '/repo'}/.kiss/mini/${ID}\n`)
    await $.turn.start({ agentId: 'w1', text: w.spawned.at(-1)?.prompt ?? '', turnId: 't1' } as never)
    await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: READY, durationMs: 1000, isAborted: false, turnId: 't1' } as never)
    expect(w.store[`kiss-mini/task/${ID}`].log).toBe(`/repo/.kiss/mini/${ID}/report.md`)
  })
}

test('a hand-off from a harness run\'s worktree puts the worker\'s worktree in the main checkout', async ($, on) => {
  const w = world(on, { cwd: '/repo/.kiss/worktrees/run9', common: '/repo' })
  await $.session.start({ cwd: '/repo/.kiss/worktrees/run9', surface: 'terminal', isInteractive: true } as never)
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief: HANDOFF_BRIEF, base: 'kiss-run', return: true } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(git(w)).toContain(`git -C /repo/.kiss/worktrees/run9 worktree add -b mini/${ID} ${WT} kiss-run`)
  expect(w.spawned[0]?.prompt).toContain(`Worktree: ${WT}\n`)
  expect(git(w)).toContain('git -C /repo check-ignore -q .kiss/')               // asked in the main checkout
})

test('a repo that does not ignore .kiss/ gets one .kiss/ line in its exclude file; a second task adds none', async ($, on) => {
  const w = world(on)
  w.ignored = false
  w.files[EXCLUDE] = '# git ls-files --others --exclude-from=.git/info/exclude\n*.log'
  await codeTask($, w)
  expect(w.files[EXCLUDE]).toBe('# git ls-files --others --exclude-from=.git/info/exclude\n*.log\n.kiss/\n')
  // The first ends, so the owner's one slot is free and the second task reaches its own worktree.
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' } as never)
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: READY, durationMs: 1000, isAborted: false, turnId: 't1' } as never)
  await w.clock.advance(1000)
  await codeTask($, w)
  expect(w.spawned).toHaveLength(2)
  expect(git(w).filter(l => l.includes('worktree add'))).toHaveLength(2)
  expect(w.files[EXCLUDE]!.split('\n').filter(l => l === '.kiss/')).toHaveLength(1)
})

test('an exclude file with a byte that is not UTF-8 keeps every byte; only the .kiss/ line is appended', async ($, on) => {
  const w = world(on)
  w.ignored = false
  w.files[EXCLUDE] = '# caf\xe9 (Latin-1)\n*.log'
  await codeTask($, w)
  expect(w.files[EXCLUDE]).toBe('# caf\xe9 (Latin-1)\n*.log\n.kiss/\n')
})

test('a code task in a submodule gets its worktree in the submodule\'s checkout and its exclude line in that checkout\'s exclude file', async ($, on) => {
  const w = world(on, { cwd: '/super/lib', common: '/super/lib', gitDir: '/super/.git/modules/lib' })
  w.ignored = false
  await codeTask($, w, '/super/lib')
  expect(git(w)).toContain(`git -C /super/lib worktree add -b mini/${ID} /super/lib/.kiss/worktrees/mini-${ID} main`)
  expect(git(w)).toContain('git -C /super/lib check-ignore -q .kiss/')
  expect(w.files['/super/.git/modules/lib/info/exclude']).toBe('.kiss/\n')
})

test('a repo with no exclude file yet gets one that holds .kiss/', async ($, on) => {
  const w = world(on)
  w.ignored = false
  await codeTask($, w)
  expect(w.files[EXCLUDE]).toBe('.kiss/\n')
})

test('a repo whose git folder has no info/ folder gets the folder and one .kiss/ line', async ($, on) => {
  const w = world(on)
  w.ignored = false
  w.noInfo = true
  await codeTask($, w)
  expect(w.files[EXCLUDE]).toBe('.kiss/\n')
  expect(git(w)).toContain(`git -C /repo worktree add -b mini/${ID} ${WT} main`)
})

test('a repo that ignores .kiss/ gets no exclude line', async ($, on) => {
  const w = world(on)
  await codeTask($, w)
  expect(EXCLUDE in w.files).toBe(false)
  expect(git(w)).toContain('git -C /repo check-ignore -q .kiss/')
  expect(git(w)).toContain(`git -C /repo worktree add -b mini/${ID} ${WT} main`)
})

test('a question task writes the exclude line too, as its folder is in .kiss/', async ($, on) => {
  const w = world(on)
  w.ignored = false
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.files[EXCLUDE]).toBe('.kiss/\n')
})

test('with the worktree inside the checkout, a worker\'s write in the checkout outside it, a git -C <checkout> commit and a .. climb are denied; inside passes', async ($, on) => {
  const { ran } = await worker($, on)
  for (const [tool, arg] of [['Edit', { file_path: '/repo/calc.py' }], ['Write', { file_path: '/repo/.kiss/notes.md' }],
    ['Write', { file_path: `${WT}/../../../calc.py` }], ['Edit', { file_path: `${WT}/../mini-other/calc.py` }],
    ['Bash', { command: 'git -C /repo commit -m x' }], ['Bash', { command: `git -C ${WT}/../../.. commit -m x` }],
    ['Bash', { command: `cd ${WT}/../../.. && git commit -am x` }]] as const) {
    expect(JSON.stringify(await call($, tool, arg)), `${tool} ${JSON.stringify(arg)}`).toContain(ONLY)
  }
  await call($, 'Edit', { file_path: `${WT}/calc.py` })
  await call($, 'Bash', { command: `git -C ${WT} commit -m x` })
  expect(ran).toEqual([`Edit ${WT}/calc.py`, `Bash cd '${WT}' && git -C ${WT} commit -m x`])
})

test('an exclude file that cannot be written (a folder in its place) does not stop the task: its worktree is made', async ($, on) => {
  const w = world(on)
  w.ignored = false
  w.excludeFolder = true
  await codeTask($, w)
  expect(git(w)).toContain(`git -C /repo worktree add -b mini/${ID} ${WT} main`)
  expect([w.store[`kiss-mini/task/${ID}`].state, w.spawned.length]).toEqual(['working', 1])
})

test('a worktree add that fails after the exclude line was written fails the task with git\'s words and holds nothing to discard', async ($, on) => {
  const w = world(on, { fail: { worktree: { stderr: 'fatal: invalid reference: main' } } })
  w.ignored = false
  await codeTask($, w)
  expect(w.files[EXCLUDE]).toBe('.kiss/\n')
  const t = w.store[`kiss-mini/task/${ID}`]
  expect([t.state, t.report, t.worktree, t.branch]).toEqual(['failed', 'fatal: invalid reference: main', undefined, undefined])
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `discard-${ID}` })).toBeUndefined()
  await ui.unmount()
})

test('a host stopped after the worktree was made leaves a task whose worktree the pane offers to Discard', async ($, on) => {
  const t = { id: 'h1', kind: 'code', title: 'h', sender: 's1', cwd: '/repo', state: 'working', started: NOW, host: 'gone', agentId: 'x', base: 'main', branch: 'mini/h1', worktree: '/repo/.kiss/worktrees/mini-h1', claimed: NOW }
  const w = world(on, { store: { 'kiss-mini/task/h1': t } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect([w.store['kiss-mini/task/h1'].state, w.store['kiss-mini/task/h1'].worktree]).toEqual(['failed', '/repo/.kiss/worktrees/mini-h1'])
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: 'discard-h1' })).toBeDefined()
  expect(await ui.find({ key: 'merge-h1' })).toBeUndefined()
  await ui.unmount()
})

for (const [name, opts] of [['another project', { project: '/elsewhere' }], ['a worktreeMismatch', { mismatch: { indexRoot: '/elsewhere' } }],
  ['no index', { indexed: false }]] as const) {
  test(`a \`codegraph status -j\` with ${name} gives no seed and no CodeGraph line; the task still starts`, async ($, on) => {
    const w = world(on, { indexed: true, ...opts })
    await codeTask($, w)
    expect(w.runs.some(a => a[0] === 'codegraph' && a[1] === 'status' && a[2] === '-j')).toBe(true)
    expect(w.runs.some(a => a[0] === 'codegraph' && a[1] !== 'status')).toBe(false)
    expect(Object.keys(w.files).some(f => f.endsWith('seed.md'))).toBe(false)
    expect(w.spawned[0]?.prompt).not.toMatch(/^CodeGraph /m)
    expect(w.store[`kiss-mini/task/${ID}`].state).toBe('working')
  })
}

test('WAITING: a returned code task waiting for the owner keeps its worktree and branch through tick, orphans and prune past 8 days', async ($, on) => {
  const w = world(on)
  await handoff($, w, true, WAITING)
  const { worktree, branch } = entry(w, ID)
  expect([entry(w, ID).state, !!worktree, !!branch]).toEqual(['waiting for you', true, true])
  await daysLater($, w, 9)
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(removes(w)).toEqual([])
  expect(rmRuns(w)).toEqual([])
  expect(entry(w, ID)).toMatchObject({ state: 'waiting for you', worktree, branch })
})

test('WAITING (interrupt): its host session ends, orphans stops it, and its worktree and branch stay for a Discard in the pane', async ($, on) => {
  const w = world(on)
  await handoff($, w, true, WAITING)
  const { worktree, branch } = entry(w, ID)
  w.session = 'h2'
  for (let i = 0; i < 5; i++) await w.clock.advance(60_000)
  expect(entry(w, ID)).toMatchObject({ state: 'failed', report: 'its host session ended', worktree, branch })
  const lines = (w.sent.at(-1)?.text ?? '').split('\n')
  expect(lines.slice(lines.indexOf('Summary: its host session ended'), lines.indexOf('Summary: its host session ended') + 2))
    .toEqual(['Summary: its host session ended', keptLine({ worktree, branch })])
  await daysLater($, w, 9)
  expect(removes(w)).toEqual([])
  expect(entry(w, ID)).toMatchObject({ worktree, branch })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('WAITING (interrupt): a working task stopped the same way names its worktree, with no line of a waiting worker', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief: HANDOFF_BRIEF, base: 'kiss-run', return: true })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  expect(entry(w, ID)).toMatchObject({ state: 'working' })
  expect(entry(w, ID).worktree).toBeTruthy()
  w.session = 'h2'
  for (let i = 0; i < 5; i++) await w.clock.advance(60_000)
  const msg = w.sent.at(-1)?.text ?? ''
  expect(entry(w, ID).state).toBe('failed')
  expect(msg).toContain('Summary: its host session ended')
  expect(msg.split('\n')).toContain(`Worktree: ${WT}`)
  expect(msg).not.toContain("waiting worker's work")
})

test('WAITING (failure after the first write): a report message the sender cannot take still leaves the worktree and branch', async ($, on) => {
  const w = world(on, { delivered: false })
  await handoff($, w, true, WAITING)
  const { worktree, branch } = entry(w, ID)
  expect(w.sent.at(-1)?.text).toContain('State: waiting for you')
  await daysLater($, w, 9)
  expect(removes(w)).toEqual([])
  expect(entry(w, ID)).toMatchObject({ state: 'waiting for you', worktree, branch })
})

test('WAITING: the message a waiting task sends its sender holds the Answer line word for word', async ($, on) => {
  const w = world(on)
  await handoff($, w, true, WAITING)
  const msg = w.sent.at(-1)?.text ?? ''
  expect(msg).toContain('State: waiting for you')
  expect(msg.split('\n')).toContain(ANSWER_LINE)
})

for (const [state, answer, ahead] of [['ready', READY, 1], ['done', 'State: done\nSummary: nothing to change.\nBranch: none', 0], ['failed', 'State: failed\nSummary: no.\nBranch: none', 0]] as const) {
  test(`WAITING: the message of a ${state} task has no Answer line`, async ($, on) => {
    const w = world(on)
    w.ahead = ahead
    await handoff($, w, true, answer)
    const msg = w.sent.at(-1)?.text ?? ''
    expect(msg).toContain(`State: ${state}`)
    expect(msg).not.toContain('Answer:')
  })
}

test('WAITING: the owner\'s answer from the pane resumes the same worker in the same worktree and branch', async ($, on) => {
  const w = world(on)
  tools(on)
  await handoff($, w, true, WAITING)
  const { worktree, branch } = entry(w, ID)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.input({ key: `answer-${ID}`, text: 'yes, floats too' })
  await ui.unmount()
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(w.sent.at(-1)?.to).toContain('w1')
  expect(w.sent.at(-1)?.text).toContain('yes, floats too')
  expect(w.spawned.length).toBe(1)
  expect(entry(w, ID)).toMatchObject({ state: 'working', agentId: 'w1', worktree, branch })
  expect(removes(w)).toEqual([])
})

for (const [name, linked, wait] of [['an unlinked waiting task shows the hint and no answer box', false, undefined],
  ['a linked waiting task shows the answer box and no hint', true, undefined],
  ['a permission wait shows its own line, no hint and no answer box', true, 'permission'],
  ['an unlinked permission wait shows its own line, no hint and no answer box', false, 'permission']] as const) {
  test(`WAITING (7.2): ${name}`, async ($, on) => {
    const w = world(on)
    await handoff($, w, true, WAITING)
    if (!linked) delete entry(w, ID).agentId
    if (wait) entry(w, ID).wait = wait
    await w.clock.advance(5_000)                     // the pane draws the ledger, which the next pass refreshes from the store
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    const hint = await ui.find({ type: 'Text', text: /not linked/ })
    expect(hint?.text).toBe(!linked && !wait ? UNLINKED : undefined)
    expect((await ui.find({ key: `answer-${ID}` })) !== undefined).toBe(linked && !wait)
    expect((await ui.find({ type: 'Text', text: /waits for a permission in the host session/ })) !== undefined).toBe(!!wait)
    await ui.unmount()
  })
}

test('WAITING (7.1): a hand-off whose brief starts with its own "# Mini task" line links its worker at the first turn, and its waiting report shows the answer box', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief: `# Mini task 1101-090000: add subtracts\n${HANDOFF_BRIEF}`, base: 'kiss-run', return: true })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  expect(w.spawned[0]?.prompt.split('\n').filter(l => l.startsWith('# Mini task'))).toEqual([`# Mini task ${ID}: add subtracts`, '# Mini task 1101-090000: add subtracts'])
  delete entry(w, ID).agentId                      // the link must come from the first turn, not the spawn's answer
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  expect(entry(w, ID).agentId).toBe('w1')
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: WAITING, durationMs: 1000, isAborted: false, turnId: 't1' })
  expect(entry(w, ID).state).toBe('waiting for you')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `answer-${ID}` })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /not linked/ })).toBeUndefined()
  await ui.unmount()
})

test('a hand-off brief gets its Kind line second, after the task-id line, as the owner\'s form does (fix round 1, F2)', async ($, on) => {
  const w = world(on)
  await handoff($, w, false)
  expect(w.spawned[0]?.prompt.split('\n').slice(0, 2)).toEqual([`# Mini task ${ID}: add subtracts`, 'Kind: bug'])
})

test('a worker\'s ready report saves its branch\'s last commit on the task', async ($, on) => {
  const w = world(on)
  await ready($, w)
  expect(git(w)).toContain(`git -C /repo rev-parse mini/${ID}`)
  expect(entry(w, ID).head).toBe(LAST)
})

test('a harness task merged into its base, then its worktree removed and its branch deleted, ends done on the next tick', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await mergedThenDeleted($, w, false)
  w.merged = true
  const before = w.sent.length
  await w.clock.advance(60_000)
  expect(git(w)).toContain(`git -C /repo merge-base --is-ancestor ${LAST} kiss-run`)
  expect(git(w).some(line => line.includes('worktree remove'))).toBe(false)
  expect([entry(w, ID).state, entry(w, ID).delivered, entry(w, ID).worktree]).toEqual(['done', 'merge', undefined])
  expect(w.toasts.filter(t => t.includes('merged into'))).toEqual([`kiss-mini ${ID}: merged into kiss-run; branch mini/${ID} is deleted, its last commit ${LAST} is in kiss-run`])
  expect(w.sent.length).toBe(before)
})

test('a merged task with a deleted branch that asked for a return sends the same text to its sender', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await mergedThenDeleted($, w, true)
  w.merged = true
  const before = w.sent.length
  await w.clock.advance(60_000)
  expect(w.sent.slice(before)).toEqual([{ to: 's1', text: `kiss-mini ${ID}: merged into kiss-run; branch mini/${ID} is deleted, its last commit ${LAST} is in kiss-run` }])
})

test('a task whose deleted branch\'s last commit is not in its base stays ready, and Discard is still offered', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await mergedThenDeleted($, w, false)
  await w.clock.advance(60_000)
  expect(git(w)).toContain(`git -C /repo merge-base --is-ancestor ${LAST} kiss-run`)
  expect(entry(w, ID).state).toBe('ready')
  expect(w.toasts.some(t => t.includes('merged into'))).toBe(false)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('a task with no saved last commit and a deleted branch stays ready, with no toast', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await mergedThenDeleted($, w, false)
  delete entry(w, ID).head
  w.merged = true
  const toasts = w.toasts.length
  await w.clock.advance(60_000)
  expect(git(w).some(line => line.includes('--is-ancestor'))).toBe(false)
  expect(entry(w, ID).state).toBe('ready')
  expect(w.toasts.length).toBe(toasts)
})

test('a session that is not the task\'s host runs no merged check (D4)', async ($, on) => {
  const store = { 'kiss-mini/task/a2': other('a2', 'h1', { state: 'ready', ahead: 1, head: LAST }), ...seedHosts }
  const w = world(on, { store })
  w.session = 'h2'
  w.merged = true
  w.branchGone = true
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  for (let i = 0; i < 2; i++) {
    await w.clock.advance(60_000)
    w.store['kiss-mini/beat/h1'] = { beat: w.clock.now() }
  }
  expect(git(w).some(line => line.includes('--is-ancestor'))).toBe(false)
  expect(w.store['kiss-mini/task/a2']).toMatchObject({ state: 'ready', host: 'h1' })
})

test('a merged task with a deleted branch whose worktree remove fails ends done, keeps its worktree path, and Discard is still offered', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo', fail: { 'worktree remove': LOCKED } })
  await handoff($, w, false)
  // The worktree is still there (its HEAD detached), the branch is deleted.
  w.gone.push(RUN)
  w.branchGone = true
  w.merged = true
  await w.clock.advance(60_000)
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  expect([entry(w, ID).state, entry(w, ID).delivered, entry(w, ID).worktree]).toEqual(['done', 'merge', WT])
  expect(w.toasts.filter(t => t.includes('merged into'))).toEqual([`kiss-mini ${ID}: merged into kiss-run; branch mini/${ID} is deleted, its last commit ${LAST} is in kiss-run; worktree kept, git could not read it: ${WT}`])
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('a ready task with a saved last commit whose branch --list fails is not read as deleted: no check on that commit, no toast', async ($, on) => {
  // `git -C <a folder that holds no repository> branch --list mini/x`, as real git answers it (exit 128).
  const w = world(on, { cwd: RUN, common: '/repo', fail: { 'branch --list': { stderr: 'fatal: not a git repository (or any of the parent directories): .git\n', exitCode: 128 } } })
  await handoff($, w, false)
  const toasts = w.toasts.length
  await w.clock.advance(60_000)
  expect(git(w)).toContain(`git -C /repo branch --list mini/${ID}`)
  expect(git(w).some(line => line.includes(`--is-ancestor ${LAST}`))).toBe(false)
  expect(entry(w, ID).state).toBe('ready')
  expect(w.toasts.length).toBe(toasts)
})

// Triage of T-4: a report's git runs in the task's own repository; a run's worktree may be gone before its worker ends.
test('a report that comes after the sender folder is gone counts its commits in the task\'s own repository', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await started($, w)
  w.gone.push(RUN)
  await turnEnds($, READY)
  expect(entry(w, ID)).toMatchObject({ state: 'ready', ahead: 1, diff: '1 file changed, 1 insertion(+), 1 deletion(-)', head: LAST })
})

for (const [why, opts] of [['no repository is left', {}], ['git fails in it', { fail: { 'rev-list': { exitCode: 128 }, diff: { exitCode: 128 }, [`rev-parse mini/${ID}`]: { exitCode: 128 } } }],
  ['git times out in it', { hang: ['rev-list', 'diff', `rev-parse mini/${ID}`] }]] as const) {
  test(`a report when ${why} says unknown, never 0 commits or no change`, async ($, on) => {
    const w = world(on, { cwd: RUN, common: '/repo', ...(opts as Opts) })
    await started($, w)
    if (why === 'no repository is left') {
      // Its worktree is gone too, so its first ready report goes back to the worker (T-5).
      w.gone.push(RUN, WT, '/repo')
      await turnEnds($, NO_BRANCH)
    }
    await turnEnds($, NO_BRANCH, 't2')
    expect(entry(w, ID)).toMatchObject({ diff: 'unknown' })
    expect([entry(w, ID).ahead, entry(w, ID).head]).toEqual([undefined, undefined])
    expect((w.sent.at(-1)?.text ?? '').split('\n')).toContain(`Branch: mini/${ID} (unknown commits)`)
  })
}

for (const [kind, args, prefix] of [['code', 'fix add --base main', `cd '${WT}' && `],
  ['question', 'ask why?', "export PYTHONDONTWRITEBYTECODE=1 PYTEST_ADDOPTS=\"-p no:cacheprovider\"; cd '/repo' && "]] as const) {
  test(`a ${kind} worker's permission question shows its command without the mod's own prefix`, async ($, on) => {
    const w = world(on)
    await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
    await $.command.run({ command: 'kiss:kiss-mini', args } as never)
    await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
    await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
    const command = `npm test -- ${'a'.repeat(300)}`
    await asks($, 'Bash', { command: prefix + command })
    expect(entry(w, ID).report).toBe(`asks permission for Bash: ${command.slice(0, 200)}`)
    // The worker's own cd, to another folder or later in the command, stays in the question.
    for (const own of ['cd /elsewhere && npm test', `npm ci; ${prefix}npm test`]) {
      await asks($, 'Bash', { command: own })
      expect(entry(w, ID).report).toBe(`asks permission for Bash: ${own}`)
    }
  })
}

test('a ready report with a changed file is not sent: the worker gets one message that names the file, and the task stays working', async ($, on) => {
  const w = world(on)
  await started($, w)
  w.dirty = ' M calc.py\n?? notes.md\n'
  await turnEnds($, READY)
  expect(entry(w, ID).state).toBe('working')
  expect(toSender(w)).toEqual([])
  expect(toWorker(w).length).toBe(1)
  expect(toWorker(w)[0]?.split('\n')).toContain('Uncommitted: calc.py, notes.md')
  expect(toWorker(w)[0]).toMatch(/commit.*report/i)
  expect(w.toasts).toEqual([])

  // Committed, its next report is ready.
  w.dirty = ''
  await turnEnds($, READY, 't2')
  expect(entry(w, ID).state).toBe('ready')
  expect(toWorker(w).length).toBe(1)
  expect(toSender(w).length).toBe(1)
  expect(toSender(w)[0]).not.toContain('Uncommitted:')
})

test('a second ready report with a changed file ends failed and names it; the worktree and the branch stay', async ($, on) => {
  const w = world(on)
  await started($, w)
  w.dirty = ' M calc.py\n'
  await turnEnds($, READY)
  await turnEnds($, READY, 't2')
  expect(entry(w, ID)).toMatchObject({ state: 'failed', worktree: WT, branch: `mini/${ID}` })
  expect(removes(w)).toEqual([])
  expect(toWorker(w).length).toBe(1)
  expect(toSender(w).length).toBe(1)
  expect(toSender(w)[0]?.split('\n')).toContain('State: failed')
  expect(toSender(w)[0]?.split('\n')).toContain('Uncommitted: calc.py')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Uncommitted: calc\.py/ })).toBeDefined()
  expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('a hand-off whose Tests line lacks an acceptance check goes back once; the second time it is ready and the message names the check', async ($, on) => {
  const w = world(on)
  await handoff($, w, true, reported(`Tests: ${SHOWN}`), CHECKS)
  expect(entry(w, ID).state).toBe('working')
  expect(toSender(w)).toEqual([])
  expect(toWorker(w).length).toBe(1)
  expect(toWorker(w)[0]?.split('\n')).toContain('Checks not shown: pytest -q `tests/a.py`')
  await turnEnds($, reported(`Tests: ${SHOWN}`), 't2')
  expect(entry(w, ID).state).toBe('ready')
  expect(toWorker(w).length).toBe(1)
  expect(toSender(w)[0]?.split('\n')).toContain('State: ready')
  expect(toSender(w)[0]?.split('\n')).toContain('Checks not shown: pytest -q `tests/a.py`')
})

for (const [name, tests] of [
  ['other spaces and backticks', 'Tests: `python3  -c "from calc import add; assert add(2,3) == 5"`: ok; `pytest -q tests/a.py`: 1 passed'],
  ['a list, one item wrapped', `Tests:\n- ${SHOWN}\n- pytest -q\n  tests/a.py: 1 passed`],
  ['a place past the 600 characters the message shows', `Tests: ${'x'.repeat(700)}; ${SHOWN}; pytest -q tests/a.py: 1 passed`],
] as const) {
  test(`an acceptance check in the Tests field is shown: ${name}`, async ($, on) => {
    const w = world(on)
    await handoff($, w, true, reported(tests), CHECKS)
    expect(entry(w, ID).state).toBe('ready')
    expect(toWorker(w)).toEqual([])
    expect(toSender(w)[0]).not.toContain('Checks not shown')
  })
}

test('the seed\'s index folder alone is no change: the report is ready at once', async ($, on) => {
  const w = world(on)
  w.dirty = '?? .codegraph/\n'
  await handoff($, w, true)
  expect([entry(w, ID).state, toWorker(w)]).toEqual(['ready', []])
})

test('an owner\'s task, with no acceptance list, gets only the commit check', async ($, on) => {
  const w = world(on)
  await ready($, w, 'State: ready\nSummary: done.')
  expect([entry(w, ID).state, toWorker(w)]).toEqual(['ready', []])
  w.dirty = ' M calc.py\n'
  await turnEnds($, 'State: ready\nSummary: done.', 't2')
  expect(entry(w, ID).state).toBe('working')
  expect(toWorker(w)[0]).toContain('Uncommitted: calc.py')
  expect(toWorker(w)[0]).not.toContain('Checks not shown')
})

for (const [how, opts] of [['throws', { hang: ['status'] }], ['exits 128', { fail: { status: { exitCode: 128 } } }]] as const) {
  test(`a git status that ${how} is no clean worktree: the message says unknown`, async ($, on) => {
    const w = world(on, opts as Opts)
    await handoff($, w, true)
    expect(entry(w, ID).state).toBe('working')
    expect(toWorker(w)[0]?.split('\n')).toContain('Uncommitted: unknown')
    await turnEnds($, READY, 't2')
    expect(entry(w, ID).state).toBe('failed')
    expect(toSender(w)[0]?.split('\n')).toContain('Uncommitted: unknown')
  })
}

test('a worker the message cannot reach does not leave the task working: it ends as at a second report', async ($, on) => {
  const w = world(on, { delivered: false })
  await started($, w)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: `KISS-MINI task ${ID}` })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  w.dirty = ' M calc.py\n'
  await turnEnds($, READY)
  expect(entry(w, ID)).toMatchObject({ state: 'failed' })
  expect(entry(w, ID).report.split('\n')).toContain('Uncommitted: calc.py')
})

test('a report sent back long after an earlier ready one starts its time limit new', async ($, on) => {
  const w = world(on)
  await handoff($, w, true)
  entry(w, ID).claimed -= 100 * 60_000
  w.dirty = ' M calc.py\n'
  await turnEnds($, READY, 't2')
  await w.clock.advance(60_000)
  expect(entry(w, ID).state).toBe('working')
})

test('a stop that lands during the check of a ready report stands: the worker gets no message', async ($, on) => {
  const w = world(on)
  await started($, w)
  w.dirty = ' M calc.py\n'
  w.onRevList = () => Object.assign(entry(w, ID), { state: 'failed', report: 'stopped', stopped: true })
  await turnEnds($, READY)
  expect(entry(w, ID)).toMatchObject({ state: 'failed', report: 'stopped' })
  expect(toWorker(w)).toEqual([])
})

test('a ready report of a task that is already merged changes nothing, and its worker gets no message', async ($, on) => {
  const w = world(on)
  await handoff($, w, true)
  w.merged = true
  await w.clock.advance(60_000)
  const [sent, was] = [w.sent.length, JSON.stringify(entry(w, ID))]
  await turnEnds($, READY, 't2')
  expect(JSON.stringify(entry(w, ID))).toBe(was)
  expect(w.sent.length).toBe(sent)
})

// T-6 (D13): a task's folder is in the main checkout's git-ignored .kiss/, so a restart keeps its brief and report.
for (const cwd of ['/repo', RUN]) {
  for (const [kind, args] of [['code', 'fix --base main'], ['question', 'ask']] as const) {
    test(`a ${kind} task from ${cwd} keeps its text, seed and report in <main checkout>/.kiss/mini/<id>, excluded before the first write`, async ($, on) => {
      const w = world(on, { cwd, common: '/repo', indexed: true })
      w.ignored = false
      await $.session.start({ cwd, surface: 'terminal', isInteractive: true } as never)
      await $.command.run({ command: 'kiss:kiss-mini', args: `${args} ${'the long bug text '.repeat(120)}` } as never)
      await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
      await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
      await turnEnds($, READY)
      const T = `/repo/.kiss/mini/${ID}`
      expect(w.writes).toEqual([[`${T}/seed.md`, true], [`${T}/task.md`, true], [`${T}/report.md`, true]])
      expect(entry(w, ID).log).toBe(`${T}/report.md`)
    })
  }
}

test('a question from a folder in no repository keeps the temporary folder', async ($, on) => {
  const w = world(on, { cwd: '/plain' })
  w.ignored = false
  w.noRepo.push('/plain')
  await $.session.start({ cwd: '/plain', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.spawned[0]?.prompt).toContain(`Task folder: /tmp/kiss-mini/${ID}\n`)
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await turnEnds($, 'State: done\nSummary: so.')
  expect(w.writes.map(([path]) => path)).toEqual([`/tmp/kiss-mini/${ID}/report.md`])
})

test('a task an older version started writes its report in the temporary folder its brief named', async ($, on) => {
  const w = world(on, { store: { 'kiss-mini/task/a1': other('a1', 's1', { kind: 'question', agentId: 'w1' }) } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  await turnEnds($, 'State: done\nSummary: so.')
  expect(entry(w, 'a1').log).toBe('/tmp/kiss-mini/a1/report.md')
})

test('prune: an ended task loses its folder in .kiss/mini, by its report or, with none, by its saved folder', async ($, on) => {
  const w = world(on, { store: {
    'kiss-mini/task/old': ended('old', { log: '/repo/.kiss/mini/old/report.md', folder: '/repo/.kiss/mini/old' }),
    'kiss-mini/task/nolog': ended('nolog', { log: undefined, folder: '/repo/.kiss/mini/nolog' }),
  } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(rmRuns(w).map(a => a.join(' ')).sort()).toEqual(['rm -rf -- /repo/.kiss/mini/nolog', 'rm -rf -- /repo/.kiss/mini/old'])
  expect([entry(w, 'old'), entry(w, 'nolog')]).toEqual([undefined, undefined])
})

for (const [id, folder] of [['', '/repo/.kiss/mini/'], ['', '/tmp/kiss-mini/'], ['.', '/repo/.kiss/mini/.'], ['.', '/tmp/kiss-mini/.'], ['..', '/repo/.kiss/mini/..'],
  ['bad', '/repo/.kiss/mini'], ['bad', '/repo/.kiss/mini/x/../bad'], ['bad', '/'], ['bad', '']] as const) {
  test(`prune: the saved folder "${folder}" of the id "${id}" removes nothing`, async ($, on) => {
    const w = world(on, { store: { [`kiss-mini/task/${id}`]: ended(id, { log: undefined, folder }) } })
    await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
    expect(rmRuns(w)).toEqual([])
  })
}

test('prune (interrupt): a remove in .kiss/mini that fails keeps the entry and toasts once; a later prune removes both', async ($, on) => {
  const fail: Record<string, { stderr: string }> = { rm: { stderr: 'rm: Operation not permitted' } }
  const w = world(on, { fail, store: { 'kiss-mini/task/old': ended('old', { log: undefined, folder: '/repo/.kiss/mini/old' }) } })
  for (let i = 0; i < 2; i++) await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(rmRuns(w)).toHaveLength(2)
  expect(entry(w, 'old')).toBeDefined()
  expect(w.toasts.filter(t => t.includes('Operation not permitted'))).toHaveLength(1)
  delete fail.rm
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(entry(w, 'old')).toBeUndefined()
})

// A stacked task: its base (another task's branch) is merged and deleted, so its own base answers no merged check.
for (const own of ['still there', 'deleted too'] as const) {
  test(`a ready task whose base branch is deleted, with its last commit in main, ends done and names main; its own branch is ${own}`, async ($, on) => {
    const w = world(on)
    await handoff($, w, true)
    w.baseGone = true
    w.branchGone = own === 'deleted too'
    w.holders = `main\n${w.branchGone ? '' : `mini/${ID}\n`}`
    await w.clock.advance(60_000)
    expect(entry(w, ID)).toMatchObject({ state: 'done', delivered: 'merge' })
    expect(git(w)).toContain(`git -C /repo for-each-ref --contains ${w.branchGone ? LAST : `mini/${ID}`} --format=%(refname:lstrip=2) refs/heads`)
    const said = w.branchGone ? `branch mini/${ID} is deleted, its last commit ${LAST} is in main; its worktree is removed`
      : `its worktree is removed; branch mini/${ID} at ${LAST}`
    expect(w.toasts.at(-1)).toBe(`kiss-mini ${ID}: merged into main; ${said}`)
    expect(toSender(w).at(-1)).toBe(`kiss-mini ${ID}: merged into main; ${said}`)
  })
}

for (const [why, holders, opts] of [
  ['its commit is only in mini branches', `mini/other\nmini/${ID}\n`, {}],
  ['git cannot list the branches that hold it', '', { fail: { 'for-each-ref': { stderr: 'error: no such commit\n', exitCode: 129 } } }],
  ['git cannot say that the base is deleted', 'main\n', { fail: { 'branch --list': { stderr: 'fatal: not a git repository\n', exitCode: 128 } } }],
] as const) {
  test(`a ready task whose base branch is deleted stays ready when ${why}`, async ($, on) => {
    const w = world(on, opts as Opts)
    await handoff($, w, true)
    w.baseGone = true
    w.holders = holders
    const [sent, toasts] = [w.sent.length, w.toasts.length]
    await w.clock.advance(60_000)
    expect(entry(w, ID)).toMatchObject({ state: 'ready', worktree: WT })
    expect([w.sent.length, w.toasts.length, removes(w)]).toEqual([sent, toasts, []])
  })
}

// A base that is a tag or a remote branch is in no `git branch --list`, but merge-base answers for it (exit 1).
for (const [base, opts] of [['a local branch', {}], ['a tag or a remote branch', { fail: { 'branch --list': { exitCode: 0 } } }]] as const) {
  test(`a ready task whose base, ${base}, is there and does not hold it stays ready, whatever other branch holds it`, async ($, on) => {
    const w = world(on, opts as Opts)
    await handoff($, w, true)
    w.holders = 'main\n'
    await w.clock.advance(60_000)
    expect(entry(w, ID).state).toBe('ready')
  })
}

// Fix round t6, F4: a "done" with changed files has work nobody would see.
test('a done report with a changed file and no commit goes back to the worker once; the second time it ends failed, its worktree and branch kept', async ($, on) => {
  const w = world(on)
  w.ahead = 0
  await started($, w)
  w.dirty = ' M calc.py\n'
  const DONE = READY.replace('State: ready', 'State: done')
  await turnEnds($, DONE)
  expect(entry(w, ID).state).toBe('working')
  expect(toSender(w)).toEqual([])
  expect(toWorker(w).length).toBe(1)
  expect(toWorker(w)[0]).toContain('Your report says done, but:\nUncommitted: calc.py\n')
  await turnEnds($, DONE, 't2')
  expect(entry(w, ID)).toMatchObject({ state: 'failed', worktree: WT, branch: `mini/${ID}` })
  expect(toWorker(w).length).toBe(1)
  expect(toSender(w)[0]?.split('\n')).toContain('Uncommitted: calc.py')
  expect(removes(w)).toEqual([])
})

test('a done report with a clean worktree and no commit stays done, with no message to the worker and no check compared', async ($, on) => {
  const w = world(on)
  w.ahead = 0
  await handoff($, w, true, 'State: done\nSummary: nothing to change.\nTests: none')
  expect([entry(w, ID).state, toWorker(w)]).toEqual(['done', []])
  expect(toSender(w)[0]).not.toContain('Checks not shown')
})

// Fix round t6, F1: with the base gone at the report, git counts no commits (exit 128): unknown, not 0.
test('a task whose base branch is deleted before its worker reports ends done once main holds its last commit', async ($, on) => {
  const w = world(on)
  await started($, w)
  w.baseGone = true
  await turnEnds($, READY)
  expect(entry(w, ID)).toMatchObject({ state: 'ready', diff: 'unknown' })
  expect(entry(w, ID).ahead).toBeUndefined()
  w.holders = `main\nmini/${ID}\n`
  await w.clock.advance(60_000)
  expect(entry(w, ID)).toMatchObject({ state: 'done', delivered: 'merge' })
  expect(toSender(w).at(-1)).toContain('merged into main')
})

// Fix round t6-2, F5: the same unknown count behind a "done".
test('a done report whose base branch is deleted is ready, as its commits cannot be counted; it ends done once main holds its last commit', async ($, on) => {
  const w = world(on)
  await started($, w)
  w.baseGone = true
  await turnEnds($, READY.replace('State: ready', 'State: done'))
  expect(entry(w, ID).state).toBe('ready')
  expect(entry(w, ID).ahead).toBeUndefined()
  w.holders = `main\nmini/${ID}\n`
  await w.clock.advance(60_000)
  expect(entry(w, ID)).toMatchObject({ state: 'done', delivered: 'merge' })
  expect(toSender(w).at(-1)).toContain('merged into main')
})

// Fix round t6, F2: a merge keeps the task's branch, so a stacked task's base is normally still there after both are merged.
for (const [name, merged, holders, state, into] of [
  ['holds it', true, 'main\n', 'done', 'mini/one'],
  ['does not, and main does', false, `main\nmini/${ID}\n`, 'done', 'main'],
  ['does not, and only mini branches do', false, `mini/${ID}\nmini/two\n`, 'ready', undefined],
] as const) {
  test(`a ready task stacked on another task's branch that is still there: the base ${name}: ${state}`, async ($, on) => {
    const w = world(on)
    await handoff($, w, true)
    entry(w, ID).base = 'mini/one'
    w.merged = merged
    w.holders = holders
    await w.clock.advance(60_000)
    expect(git(w)).toContain(`git -C /repo merge-base --is-ancestor mini/${ID} mini/one`)
    expect(entry(w, ID).state).toBe(state)
    expect(toSender(w).filter(m => m.includes('merged into')).map(m => /merged into ([^;]*);/.exec(m)?.[1])).toEqual(into ? [into] : [])
  })
}
