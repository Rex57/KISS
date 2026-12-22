// kiss-mini: prune and Discard.
import { expect, test } from 'claude-code/testing'
import { NOW, ID, world, status, pin, PANE, WT, ready, git, ONLY, worker, call, DAY, ended, rmRuns, entry, RUN, discard, LOCKED, NOT_WT, handoff, working, started, other, removes } from './world'

test('a delivered task keeps no PR body, diff or tests', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `push-${ID}` })
  await ui.unmount()
  // The ledger entry is the contract every session reads.
  const t = w.store[`kiss-mini/task/${ID}`]
  expect(t.state).toBe('done')
  expect([t.pr, t.diff, t.tests]).toEqual([undefined, undefined, undefined])
})

test('the host forgets a task ended over 7 days ago, keeps a newer one and one that still holds a worktree', async ($, on) => {
  const day = 24 * 3600_000
  const old = { kind: 'question', title: 'q', sender: 's0', cwd: '/repo', started: NOW - 9 * day }
  world(on, {
    store: {
      'kiss-mini/task/old': { ...old, id: 'old', state: 'done', finished: NOW - 8 * day },
      'kiss-mini/task/new': { ...old, id: 'new', state: 'done', finished: NOW - 6 * day },
      'kiss-mini/task/wt': { ...old, id: 'wt', kind: 'code', state: 'failed', finished: NOW - 8 * day, worktree: '/tmp/x' },
    },
  })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  const list = await status($)
  expect(list).not.toContain('old ')
  expect(list).toContain('new question done')
  expect(list).toContain('wt code failed')
})

test('prune: a task ended 8 days ago that holds nothing loses its folder and all it holds, and then its entry; no log: the folder by its id', async ($, on) => {
  const w = world(on, { store: { 'kiss-mini/task/old': ended('old'), 'kiss-mini/task/nolog': ended('nolog', { log: undefined }) } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(rmRuns(w)).toHaveLength(2)
  expect(rmRuns(w)).toContainEqual(['rm', '-rf', '--', '/tmp/kiss-mini/old'])
  expect(rmRuns(w)).toContainEqual(['rm', '-rf', '--', '/tmp/kiss-mini/nolog'])
  expect(entry(w, 'old')).toBeUndefined()
  expect(entry(w, 'nolog')).toBeUndefined()
})

test('prune: a task ended 6 days ago, one that holds a worktree or a branch, and a running task keep their folders and entries', async ($, on) => {
  const w = world(on, {
    store: {
      'kiss-mini/task/new': ended('new', { finished: NOW - 6 * DAY }),
      'kiss-mini/task/wt': ended('wt', { kind: 'code', worktree: '/tmp/kiss-mini/wt/wt' }),
      'kiss-mini/task/br': ended('br', { kind: 'code', state: 'failed', branch: 'mini/br' }),
      'kiss-mini/task/run': ended('run', { state: 'working', finished: undefined }),
    },
  })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(rmRuns(w)).toEqual([])
  for (const id of ['new', 'wt', 'br', 'run']) expect(entry(w, id)).toBeDefined()
})

for (const [name, log] of [
  ['an empty path', ''],
  ['the root', '/report.md'],
  ['a path with ..', '/tmp/x/../kiss-mini/bad/report.md'],
  ['a .. as the last parts', '/tmp/kiss-mini/bad/../report.md'],
  ["another task's id", '/tmp/kiss-mini/other/report.md'],
  ['another parent folder', '/tmp/not-kiss/bad/report.md'],
  ['a relative path', 'kiss-mini/bad/report.md'],
  ['the .kiss/mini folder itself', '/repo/.kiss/mini/report.md'],
  ['.kiss/mini after a ..', '/repo/.kiss/x/../mini/bad/report.md'],
  ["another task's id in .kiss/mini", '/repo/.kiss/mini/other/report.md'],
  ['a folder below the task\'s own', '/repo/.kiss/mini/bad/scratch/report.md'],
  ['a mini folder outside .kiss', '/repo/mini/bad/report.md'],
  ['another folder of .kiss', '/repo/.kiss/runs/bad/report.md'],
  ['a relative .kiss/mini path', '.kiss/mini/bad/report.md'],
] as const) {
  test(`prune: a stored path that is ${name} removes nothing`, async ($, on) => {
    const w = world(on, { store: { 'kiss-mini/task/bad': ended('bad', { log }) } })
    await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
    expect(rmRuns(w)).toEqual([])
    // Such a path cannot get better, so the entry does not wait for it.
    expect(entry(w, 'bad')).toBeUndefined()
  })
}

for (const how of ['a merge', 'a press'] as const) {
  test(`prune: a task delivered by ${how} long after its report keeps its folder and entry for 7 more days`, async ($, on) => {
    const w = world(on)
    if (how === 'a merge') await handoff($, w, false)
    else await ready($, w)
    w.store[`kiss-mini/task/${ID}`].finished = NOW - 8 * DAY
    if (how === 'a merge') w.merged = true
    else {
      const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
      await ui.press({ key: `push-${ID}` })
      await ui.unmount()
    }
    await w.clock.advance(120_000)
    expect(entry(w, ID).state).toBe('done')
    expect(rmRuns(w)).toEqual([])
    expect(entry(w, ID)).toBeDefined()
    // The window runs from the delivery: 6 days on it holds, 8 days on it is over. (The 5 s timer forbids a real advance of days.)
    entry(w, ID).deliveredAt -= 6 * DAY
    await w.clock.advance(120_000)
    expect(rmRuns(w)).toEqual([])
    entry(w, ID).deliveredAt -= 2 * DAY
    await w.clock.advance(120_000)
    expect(rmRuns(w)).toHaveLength(1)
    expect(entry(w, ID)).toBeUndefined()
  })
}

test('a late merge leaves the pane\'s time at the worker\'s, and the task sorts by its delivery', async ($, on) => {
  const store: Record<string, unknown> = {}
  for (let i = 0; i < 12; i++) store[`kiss-mini/task/q${i}`] = { ...ended(`q${i}`), finished: NOW - i }
  const w = world(on, { store })
  await handoff($, w, false)
  Object.assign(entry(w, ID), { started: NOW - 2 * DAY - 240_000, finished: NOW - 2 * DAY })
  w.merged = true
  await w.clock.advance(60_000)
  expect(entry(w, ID).state).toBe('done')
  expect(entry(w, ID).finished).toBe(NOW - 2 * DAY)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: new RegExp(`${ID} .*done.*· 4m`) })).toBeDefined()
  await ui.unmount()
})

test('prune: a removal that fails keeps the entry, and a later prune removes both', async ($, on) => {
  const fail: Record<string, { stderr: string }> = { rm: { stderr: 'rm: Operation not permitted' } }
  const w = world(on, { fail, store: { 'kiss-mini/task/old': ended('old') } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(rmRuns(w)).toHaveLength(1)
  expect(entry(w, 'old')).toBeDefined()
  delete fail.rm
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(rmRuns(w)).toHaveLength(2)
  expect(entry(w, 'old')).toBeUndefined()
})

test('prune: a removal that keeps failing toasts its stderr once per task, and the retries go on', async ($, on) => {
  const w = world(on, { fail: { rm: { stderr: 'rm: Permission denied' } }, store: { 'kiss-mini/task/old': ended('old') } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(w.toasts.filter(t => t.includes('Permission denied'))).toHaveLength(1)
  expect(w.toasts.at(-1)).toContain('old')
  expect(entry(w, 'old').rmToasted).toBe(true)
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(rmRuns(w)).toHaveLength(2)
  expect(w.toasts.filter(t => t.includes('Permission denied'))).toHaveLength(1)
})

test('prune: an rm that cannot run keeps the entry and raises nothing; the session starts', async ($, on) => {
  const w = world(on, { hang: ['rm'], store: { 'kiss-mini/task/old': ended('old'), 'kiss-mini/task/next': ended('next', { state: 'working', finished: undefined }) } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(entry(w, 'old')).toBeDefined()
  // The host's start goes on past the prune: the waiting task gets its worker.
  expect(w.spawned).toHaveLength(1)
})

test('a scratch copy: from the worktree a clone to T/scratch passes, and git init in that copy is denied', async ($, on) => {
  const { ran } = await worker($, on)
  const T = `/repo/.kiss/mini/${ID}`
  const clone = `cd '${WT}' && git clone -q . "${T}/scratch/copy"`
  await call($, 'Bash', { command: clone })
  expect(ran).toEqual([`Bash ${clone}`])
  expect(JSON.stringify(await call($, 'Bash', { command: `cd '${T}/scratch/copy' && git init` }))).toContain(ONLY)
  expect(JSON.stringify(await call($, 'Bash', { command: `git -C '${T}/scratch/copy' init` }))).toContain(ONLY)
  expect(ran).toHaveLength(1)
})

test('Merge is refused while the checkout has a merge of its own under way: no merge, no abort, one toast', async ($, on) => {
  const w = world(on)
  await ready($, w)
  w.merging = true
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `merge-${ID}` })
  expect(git(w).some(line => line.includes(' merge --no-edit') || line.includes('--abort'))).toBe(false)
  expect(w.toasts.at(-1)).toContain(`${ID}: merge failed: a merge is under way in /repo`)
  expect(await status($)).toContain(`${ID} code ready`)
  await ui.unmount()
})

test('a delivery whose command throws is released: one toast, no claim left, the buttons drawn again', async ($, on) => {
  const w = world(on, { hang: ['gh'] })
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `pr-${ID}` })
  expect(w.toasts.at(-1)).toContain(`kiss-mini ${ID}: pr failed`)
  expect(w.store[`kiss-mini/task/${ID}`].busy).toBeUndefined()
  expect(await ui.find({ key: `pr-${ID}` })).toBeDefined()
  expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('a failed worktree add leaves no worktree to Discard, and the task ends with a time', async ($, on) => {
  const w = world(on, { fail: { worktree: { stderr: "fatal: invalid reference: nosuch" } } })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix it --base nosuch' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  const t = w.store[`kiss-mini/task/${ID}`]
  expect([t.state, t.worktree, t.branch, t.finished]).toEqual(['failed', undefined, undefined, NOW])
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `discard-${ID}` })).toBeUndefined()
  await ui.unmount()
})

test('an ended task that still holds a worktree stays in the pane past the last 10 ended', async ($, on) => {
  const base = { kind: 'question', title: 'q', sender: 's0', cwd: '/repo', started: NOW, state: 'done' }
  const store: Record<string, unknown> = { 'kiss-mini/task/kept': { ...base, id: 'kept', kind: 'code', state: 'failed', worktree: '/tmp/x', branch: 'mini/kept' } }
  for (let i = 0; i < 12; i++) store[`kiss-mini/task/q${i}`] = { ...base, id: `q${i}`, finished: NOW - i }
  world(on, { store })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: 'discard-kept' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /q11 question/ })).toBeUndefined()
  await ui.unmount()
})

test('with real-length paths a long task text still gives a brief of at most 1,500 characters', async ($, on) => {
  // Made-up paths as long as a real temp folder and a real session's scratch folder.
  const tmp = '/var/folders/x_/abcdefghijklmnopqrstuvwxyz01/T/'
  const cwd = pin('/home/someone/.cache/agent-501/-home-someone-Projects-Repo-SOMEAPP-0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/scratchpad/run1/repo-0123456789abcdefghij')
  const w = world(on, { tmp, cwd })
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: `fix ${'the long bug text '.repeat(30)}`.trim() } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.spawned[0]?.prompt.length).toBeLessThanOrEqual(1500)
  expect(w.spawned[0]?.prompt).toContain('task.md')
})

test('Discard clears a worktree git no longer lists, so the task can leave the ledger', async ($, on) => {
  const w = world(on, { fail: { 'worktree remove': { stderr: `fatal: '${WT}' is not a working tree` } } })
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `discard-${ID}` })
  expect(git(w)).toContain(`git -C /repo branch -D mini/${ID}`)
  expect([w.store[`kiss-mini/task/${ID}`].state, w.store[`kiss-mini/task/${ID}`].worktree]).toEqual(['done', undefined])
  expect(w.toasts.some(text => text.includes('worktree kept'))).toBe(false)
  await ui.unmount()
})

test('Discard of a harness task whose sender folder is gone removes the worktree and the branch in the task\'s repository', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await handoff($, w, false)
  w.gone.push(RUN)
  const toasts = w.toasts.length
  const { t } = await discard($, w)
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  expect(git(w)).toContain(`git -C /repo branch -D mini/${ID}`)
  expect([t.state, t.worktree]).toEqual(['done', undefined])
  expect(w.toasts.length).toBe(toasts)
})

test('a harness task merged into its base while its sender folder is gone ends done; its worktree goes in its repository', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await handoff($, w, false)
  w.gone.push(RUN)
  w.merged = true
  await w.clock.advance(60_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('done')
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
})

test('Discard keeps a /var worktree that git lists by its /private/var spelling: the task stays open with it, a toast', async ($, on) => {
  const w = world(on, { common: '/var/kiss', fail: { 'worktree remove': LOCKED } })
  await ready($, w)
  const wt = `/var/kiss/.kiss/worktrees/mini-${ID}`
  w.worktrees = `worktree /repo\nHEAD abc\nbranch refs/heads/main\n\nworktree /private${wt}\nHEAD def\nlocked\n`
  const { t, offered } = await discard($, w)
  expect([t.state, t.worktree, offered]).toEqual(['ready', wt, true])
  expect(w.toasts.at(-1)).toContain(`worktree kept at ${wt}`)
  expect(git(w).some(line => line.includes('branch -D'))).toBe(false)
})

test('Discard whose worktree folder is gone before the first press works in the sender\'s folder', async ($, on) => {
  // The worktree's git folder cannot be asked, so the task's repository is its sender's folder.
  const w = world(on, { cwd: '/srv/app', fail: { 'worktree remove': { stderr: `fatal: '${WT}' is not a working tree` } } })
  await ready($, w)
  w.gone.push(WT)
  const { t } = await discard($, w)
  expect(git(w)).toContain('git -C /srv/app worktree list --porcelain')
  expect(git(w)).toContain(`git -C /srv/app branch -D mini/${ID}`)
  expect(t.state).toBe('done')
})

test('Discard whose worktree list fails keeps the task open with its worktree, and toasts git\'s words', async ($, on) => {
  const w = world(on, { fail: { 'worktree remove': { stderr: `fatal: '${WT}' is not a working tree` }, 'worktree list': { stderr: 'fatal: unable to read the worktree list' } } })
  await ready($, w)
  const { t, offered } = await discard($, w)
  expect(w.toasts.at(-1)).toContain('fatal: unable to read the worktree list')
  expect([t.state, t.worktree, t.branch, offered]).toEqual(['ready', WT, `mini/${ID}`, true])
  expect(git(w).some(line => line.includes('branch -D'))).toBe(false)
})

test('Discard whose branch -D fails after the worktree went toasts; the task stays open with its branch and no worktree', async ($, on) => {
  const w = world(on, { fail: { 'branch -D': { stderr: `error: cannot delete branch 'mini/${ID}'` } } })
  await ready($, w)
  const { t, offered } = await discard($, w)
  expect(w.toasts.at(-1)).toContain(`discard failed: error: cannot delete branch 'mini/${ID}'`)
  expect([t.state, t.worktree, t.branch, offered]).toEqual(['ready', undefined, `mini/${ID}`, true])
})

test('a Discard interrupted after the worktree went, with the sender folder gone, finishes on a second press', async ($, on) => {
  const hang = ['branch -D']
  const w = world(on, { cwd: RUN, common: '/repo', hang })
  await handoff($, w, false)
  w.gone.push(RUN)
  expect((await discard($, w)).t.state).toBe('ready')
  w.gone.push(WT)
  hang.length = 0
  const { t, offered } = await discard($, w)
  expect(git(w).filter(line => line === `git -C /repo branch -D mini/${ID}`).length).toBe(2)
  expect([t.state, offered]).toEqual(['done', false])
})

test('an owner\'s code task has its main checkout saved as its repository from its start', async ($, on) => {
  const owner = world(on)
  await ready($, owner)
  expect(owner.store[`kiss-mini/task/${ID}`].repo).toBe('/repo')
})

test('a hand-off has its main checkout saved as its repository from its start, not the run\'s worktree it came from', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await handoff($, w, false)
  expect(w.store[`kiss-mini/task/${ID}`].repo).toBe('/repo')
})

test('Discard of a harness task whose worktree folder and sender folder are both gone before the first press works in its main checkout', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo', fail: NOT_WT })
  await handoff($, w, false)
  w.gone.push(RUN, WT)
  const toasts = w.toasts.length
  const { t, offered } = await discard($, w)
  expect(git(w)).toContain('git -C /repo worktree list --porcelain')
  expect(git(w)).toContain(`git -C /repo branch -D mini/${ID}`)
  expect([t.state, t.worktree, t.repo, offered]).toEqual(['done', undefined, '/repo', false])
  expect(w.toasts.length).toBe(toasts)
})

test('a task an older version saved with a gone folder as its repository is cleared by one Discard in the main checkout its worktree path names', async ($, on) => {
  // The stuck entry's shape: a ready hand-off whose worktree, sender folder (the run's worktree) and branch are gone, and
  // whose saved repository is that gone sender folder. Real git: `branch -D` of a deleted branch says it is not found.
  const stuck = { id: ID, kind: 'code', title: 'add subtracts', brief: 'x', return: false, sender: 's0', cwd: RUN, state: 'ready', started: NOW, finished: NOW, host: 's1', base: 'kiss-run', branch: `mini/${ID}`, worktree: WT, ahead: 1, repo: RUN }
  const w = world(on, { store: { [`kiss-mini/task/${ID}`]: stuck }, fail: { ...NOT_WT, 'branch -D': { stderr: `error: branch 'mini/${ID}' not found` } } })
  w.gone.push(RUN, WT)
  w.branchGone = true
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const toasts = w.toasts.length
  const { t, offered } = await discard($, w)
  expect(git(w)).toContain(`git -C /repo branch -D mini/${ID}`)
  expect([t.state, t.worktree, t.repo, offered]).toEqual(['done', undefined, '/repo', false])
  expect(w.toasts.length).toBe(toasts)
})

test('a Discard interrupted after the worktree went, with both folders gone before the first press, finishes on a second press in its main checkout', async ($, on) => {
  const hang = ['branch -D']
  const w = world(on, { cwd: RUN, common: '/repo', hang, fail: NOT_WT })
  await handoff($, w, false)
  w.gone.push(RUN, WT)
  expect((await discard($, w)).t.state).toBe('ready')
  hang.length = 0
  const { t, offered } = await discard($, w)
  expect(git(w).filter(line => line === `git -C /repo branch -D mini/${ID}`).length).toBe(2)
  expect([t.state, offered]).toEqual(['done', false])
})

test('Discard whose branch -D fails after the worktree went, with both folders gone, toasts git\'s words; the task stays ready in its main checkout', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo', fail: { ...NOT_WT, 'branch -D': { stderr: `error: cannot delete branch 'mini/${ID}'` } } })
  await handoff($, w, false)
  w.gone.push(RUN, WT)
  const { t, offered } = await discard($, w)
  expect(w.toasts.at(-1)).toContain(`discard failed: error: cannot delete branch 'mini/${ID}'`)
  expect([t.state, t.worktree, t.repo, offered]).toEqual(['ready', undefined, '/repo', true])
})

test('Discard of a task whose repository is gone too ends done, toasts the missing repository and writes nothing (D3)', async ($, on) => {
  // Three tasks with no repository left: one saved by the fixed mod, one older with a worktree path of no known form, one
  // older with only a branch and a saved repository; each toast names the repository the task names, else its sender folder.
  const base = { kind: 'code', title: 't', brief: 'x', sender: 's0', cwd: RUN, state: 'ready', started: NOW, host: 's1', base: 'kiss-run' }
  const cases = {
    a1: { ...base, id: 'a1', branch: 'mini/a1', worktree: '/repo/.kiss/worktrees/mini-a1', repo: '/repo' },
    a2: { ...base, id: 'a2', branch: 'mini/a2', worktree: '/srv/wt-a2' },
    a3: { ...base, id: 'a3', branch: 'mini/a3', repo: '/old' },
  }
  const w = world(on, { store: Object.fromEntries(Object.entries(cases).map(([id, t]) => [`kiss-mini/task/${id}`, t])) })
  w.gone.push(RUN, '/repo', '/repo/.kiss/worktrees/mini-a1', '/srv/wt-a2', '/old')
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const before = git(w).length
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  for (const id of Object.keys(cases)) await ui.press({ key: `discard-${id}` })
  for (const id of Object.keys(cases)) expect(await ui.find({ key: `discard-${id}` })).toBeUndefined()
  await ui.unmount()
  expect(w.toasts.slice(-3)).toEqual([
    'kiss-mini a1: discarded; its repository /repo is gone, so nothing was left to remove',
    `kiss-mini a2: discarded; its repository ${RUN} is gone, so nothing was left to remove`,
    'kiss-mini a3: discarded; its repository /old is gone, so nothing was left to remove',
  ])
  expect(Object.keys(cases).map(id => w.store[`kiss-mini/task/${id}`].state)).toEqual(['done', 'done', 'done'])
  expect(git(w).slice(before).filter(line => !/ rev-parse /.test(line))).toEqual([])
})

test('Discard whose main checkout holds its repository but git fails in it fails with git\'s words; the task stays ready with its worktree', async ($, on) => {
  const fail: Record<string, { stderr: string; exitCode: number }> = {}
  const w = world(on, { cwd: RUN, common: '/repo', fail })
  await handoff($, w, false)
  w.gone.push(RUN, WT)
  // `git -C <a repository with core.repositoryformatversion 99> rev-parse --path-format=absolute --git-common-dir`, as real git answers it.
  fail['--git-common-dir'] = { stderr: 'fatal: Expected git repo version <= 1, found 99\n', exitCode: 128 }
  const before = git(w).length
  const { t, offered } = await discard($, w)
  expect(w.toasts.at(-1)).toBe(`kiss-mini ${ID}: discard failed: fatal: Expected git repo version <= 1, found 99`)
  expect([t.state, t.worktree, offered]).toEqual(['ready', WT, true])
  expect(git(w).slice(before).filter(line => / worktree remove | branch -D /.test(line))).toEqual([])
})

test('Discard whose main checkout folder holds no repository, with the worktree and sender folder gone, ends done with the D3 toast', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await handoff($, w, false)
  w.gone.push(RUN, WT)
  w.noRepo.push('/repo')
  const before = git(w).length
  const { t, offered } = await discard($, w)
  expect(w.toasts.at(-1)).toBe(`kiss-mini ${ID}: discarded; its repository /repo is gone, so nothing was left to remove`)
  expect([t.state, offered]).toEqual(['done', false])
  expect(git(w).slice(before).filter(line => / worktree remove | branch -D /.test(line))).toEqual([])
})

test('Discard whose sender folder is a worktree with a dangling .git file, with the mini worktree and main checkout gone, ends done with the D3 toast', async ($, on) => {
  const w = world(on, { cwd: RUN, common: '/repo' })
  await handoff($, w, false)
  w.gone.push(WT, '/repo')
  w.dangling.push(RUN)
  const before = git(w).length
  const { t, offered } = await discard($, w)
  expect(w.toasts.at(-1)).toBe(`kiss-mini ${ID}: discarded; its repository /repo is gone, so nothing was left to remove`)
  expect([t.state, offered]).toEqual(['done', false])
  expect(git(w).slice(before).filter(line => / worktree remove | branch -D /.test(line))).toEqual([])
})

test('Discard whose --git-common-dir times out, with the worktree and sender folder there, fails and stays ready with its worktree', async ($, on) => {
  const hang: string[] = []
  const w = world(on, { hang })
  await ready($, w)
  hang.push('--git-common-dir')
  const before = git(w).length
  const { t, offered } = await discard($, w)
  // The mod's catch toasts what the engine passes for a process.run that threw.
  expect(w.toasts.at(-1)).toBe(`kiss-mini ${ID}: discard failed: HooksError: no implementation for process.run`)
  expect([t.state, t.worktree, offered]).toEqual(['ready', WT, true])
  expect(git(w).slice(before).filter(line => / worktree remove | branch -D /.test(line))).toEqual([])
})

test('a Discard whose branch is already deleted (an interrupted press deleted it) ends done', async ($, on) => {
  const w = world(on, { fail: { 'branch -D': { stderr: `error: branch 'mini/${ID}' not found` } } })
  await ready($, w)
  w.branchGone = true
  const toasts = w.toasts.length
  expect((await discard($, w)).t.state).toBe('done')
  expect(w.toasts.length).toBe(toasts)
})

test('Merge of an owner\'s task whose sender folder is gone toasts the missing folder, writes nothing, stays ready', async ($, on) => {
  const w = world(on)
  await ready($, w)
  w.gone.push('/repo')
  const before = git(w).length
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `merge-${ID}` })
  await ui.unmount()
  expect(w.toasts.at(-1)).toContain("merge failed: fatal: cannot change to '/repo': No such file or directory")
  expect(git(w).slice(before).filter(line => !/ rev-parse | diff /.test(line))).toEqual([])
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('ready')
})
