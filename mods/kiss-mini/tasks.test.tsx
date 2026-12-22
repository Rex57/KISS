// kiss-mini: hand-off, watch, progress, stop and lost hosts.
import { expect } from 'claude-code/testing'
import { DAY, BAND, NOW, ID, type Opts, world, status, PANE, WT, READY, ready, git, worker, call, ended, entry, discard, HANDOFF_BRIEF, handoff, reported, LONG, CUT, watch, tools, working, listed, asks, openCalls, turnEnds, started, ownerStop, other, seedHosts, ONLY_READS, toWorker, test } from './world'

for (const [name, tests, want] of [
  ['a list', 'Tests:\n- pytest: 3 passed\n- mutant: caught', 'pytest: 3 passed; mutant: caught'],
  ['a list after one blank line', 'Tests:\n\n- pytest: 3 passed\n- mutant: caught', 'pytest: 3 passed; mutant: caught'],
  ['an indented star list', 'Tests:\n  * pytest: 3 passed\n  * mutant: caught', 'pytest: 3 passed; mutant: caught'],
  ['text on the line and a list', 'Tests: all ran\n- pytest: 3 passed', 'all ran; pytest: 3 passed'],
  ['one line', 'Tests: pytest: 3 passed', 'pytest: 3 passed'],
  ['no line', 'Note: nothing', 'not reported'],
  ['an empty line with no list', 'Tests:', 'not reported'],
  ['a very long list', `Tests:\n${LONG}`, CUT],
  ['a wrapped bullet', 'Tests:\n- pytest: 3 passed\n  on Python 3.12\n- mutant: caught', 'pytest: 3 passed on Python 3.12; mutant: caught'],
  ['a wrap on the last bullet, then a blank line', 'Tests:\n- pytest: 3 passed\n  on Python 3.12\n\n  not this', 'pytest: 3 passed on Python 3.12'],
  ['a list, then the next field', 'Tests:\n- pytest: 3 passed\nMutants: the guard: its test fails', 'pytest: 3 passed'],
] as const) {
  test(`a report's Tests field relays and shows the same text: ${name}`, async ($, on) => {
    const w = world(on)
    // A brief with no acceptance list: the Tests field alone is under test.
    await handoff($, w, true, reported(tests), 'Summary: add() subtracts.')
    const text = w.sent.filter(m => !m.text.startsWith('KISS-MINI task'))[0]?.text ?? ''
    expect(text.split('\n')).toContain(`Tests: ${want}`)
    expect(w.store[`kiss-mini/task/${ID}`].tests).toBe(want)
  })
}

test('a list under Summary stays with the summary, and the next field joins no Tests line', async ($, on) => {
  const w = world(on)
  await handoff($, w, true, ['State: ready', 'Summary: did two things', '- one', '- two', 'Tests:', '- pytest: 3 passed', 'Branch: none', '- not a test'].join('\n'))
  const text = w.sent.filter(m => !m.text.startsWith('KISS-MINI task'))[0]?.text ?? ''
  expect(text).toContain('Summary: did two things\n- one\n- two\n')
  expect(text.split('\n')).toContain('Tests: pytest: 3 passed')
  expect(w.store[`kiss-mini/task/${ID}`].tests).toBe('pytest: 3 passed')
})

test('a hand-off from the harness branches from the base it names and returns one report in the report format', async ($, on) => {
  const w = world(on, { branch: 'dev' })
  const r = await handoff($, w, true)
  expect(JSON.stringify(r)).toContain(ID)
  expect(git(w)).toContain(`git -C /repo worktree add -b mini/${ID} ${WT} kiss-run`)
  expect(w.spawned[0]?.prompt).toContain('Return: harness')
  expect(w.spawned[0]?.prompt).toContain('Current behaviour: add(2, 3) gives -1.')
  const back = w.sent.filter(m => !m.text.startsWith('KISS-MINI task'))
  expect(back.length).toBe(1)
  expect(back[0]?.to).toContain('s1')
  const text = back[0]?.text ?? ''
  expect(text).toContain('State: ready')
  expect(text).toContain('Summary: add(a, b) now returns the sum.')
  expect(text).toContain(`Branch: mini/${ID}    Commits: abc1234 fix: add returns the sum`)
  expect(text).toContain('Tests: python3 -m pytest: 3 passed')
  expect(text).toContain(`Full log: /repo/.kiss/mini/${ID}/report.md`)
})

test('a hand-off with return off sends nothing back', async ($, on) => {
  const w = world(on)
  await handoff($, w, false)
  expect(w.sent.filter(m => !m.text.startsWith('KISS-MINI task'))).toEqual([])
  expect(await status($)).toContain(`${ID} bug ready: add subtracts`)
})

test('a watched CI run that goes from running to passed moves from watching to done, with one toast', async ($, on) => {
  const w = world(on)
  await watch($, w, 'run 123')
  expect(await status($)).toContain(`${ID} watch watching: run 123`)
  expect(w.spawned).toEqual([])
  const toasts = w.toasts.length
  w.gh.run = 'completed success'
  await w.clock.advance(60_000)
  expect(await status($)).toContain(`${ID} watch done: run 123 - passed`)
  expect(w.toasts.length).toBe(toasts + 1)
})

test('with the clock run past 24 hours, an open watch ends as expired', async ($, on) => {
  const w = world(on)
  await watch($, w, 'pr 12')
  // The watch's start moves back, as in daysLater: a real advance of a day is thousands of ticks.
  entry(w, ID).started -= DAY - 5 * 60_000
  await w.clock.advance(120_000)
  expect(await status($)).toContain(`${ID} watch watching`)
  entry(w, ID).started -= 5 * 60_000
  await w.clock.advance(120_000)
  expect(await status($)).toContain(`${ID} watch done: pr 12 - expired`)
})

test('with no change the checks space out to every 10 minutes, and no model is asked', async ($, on) => {
  const w = world(on)
  await watch($, w, 'pr 12')
  await w.clock.advance(60 * 60_000)
  const gaps = w.ghAt.slice(1).map((at, i) => at - (w.ghAt[i] ?? 0))
  expect(gaps.slice(0, 2)).toEqual([60_000, 120_000])
  expect(gaps.slice(-2)).toEqual([600_000, 600_000])
  expect(w.models).toBe(0)
})

test('a watched test command that fails ends failed with its last lines', async ($, on) => {
  const w = world(on)
  await watch($, w, 'pytest -q --fail')
  await w.clock.advance(60_000)
  expect(await status($)).toContain(`${ID} watch failed: pytest -q --fail - exit 1: collected 3 · line a · FAILED test_add - assert -1 == 5`)
  expect(w.spawned).toEqual([])
})

test('a working task\'s row shows its kind, title, state, step n of m and its last tool call', async ($, on) => {
  const w = world(on)
  tools(on)
  await working($, w)
  await $.tool.call({ tool: 'mcp__kiss__progress', step: 2, total: 5, agentId: 'w1' } as never)
  await $.tool.call({ tool: 'Read', file_path: '/tmp/wt/calc.py', agentId: 'w1' } as never)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const text = JSON.stringify(await ui.drawn())
    for (const part of [`${ID} code working: fix add so it returns the sum`, 'step 2 of 5', 'Read /tmp/wt/calc.py']) expect(text).toContain(part)
    await ui.unmount()
  }
})

test('the status line asks the small model at most every 30 seconds, and only on a new tool call', async ($, on) => {
  const w = world(on)
  tools(on)
  await working($, w)
  await $.tool.call({ tool: 'Read', file_path: 'calc.py', agentId: 'w1' } as never)
  expect(w.models).toBe(1)
  await w.clock.advance(10_000)
  await $.tool.call({ tool: 'Grep', pattern: 'add', agentId: 'w1' } as never)
  expect(w.models).toBe(1)
  await w.clock.advance(20_000)
  expect(w.models).toBe(1)
  await $.tool.call({ tool: 'Edit', file_path: 'calc.py', agentId: 'w1' } as never)
  expect(w.models).toBe(2)
  // The status line is written after the tool result went back: let it land.
  await w.clock.settle()
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /reads calc\.py \(2\)/ })).toBeDefined()
  await ui.unmount()
})

test('a task waiting for the owner sorts above a working task, and the band opens the pane', async ($, on) => {
  const base = { kind: 'question', sender: 's1', cwd: '/repo', started: NOW, host: 's1' }
  const w = world(on, {
    store: {
      'kiss-mini/task/a-work': { ...base, id: 'a-work', title: 'working one', state: 'working' },
      'kiss-mini/task/b-wait': { ...base, id: 'b-wait', title: 'waiting one', state: 'waiting for you' },
    },
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const text = JSON.stringify(await ui.drawn())
  expect(text.indexOf('waiting one')).toBeLessThan(text.indexOf('working one'))
  await ui.unmount()
  const band = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await band.press({ key: 'mini-open' })
  expect(w.opened).toContain('kiss-mini')
  await band.unmount()
  expect(w.sent).toEqual([])
})

test('a fourth harness code task waits while three run, and an owner task still starts', async ($, on) => {
  const running = (n: number) => ({
    id: `h${n}`, kind: 'code', title: `harness ${n}`, brief: 'Kind: code', return: true, sender: 'c1', cwd: '/repo',
    state: 'working', started: NOW, host: 's1', agentId: `x${n}`, base: 'run', branch: `mini/h${n}`, worktree: `/tmp/h${n}`,
  })
  const w = world(on, { store: { 'kiss-mini/task/h1': running(1), 'kiss-mini/task/h2': running(2), 'kiss-mini/task/h3': running(3) } })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'code', title: 'fourth', brief: 'Kind: code', base: 'run', return: true } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(w.spawned).toEqual([])
  expect(await status($)).toContain(`${ID} code working: fourth`)
  await w.clock.advance(1_000)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'owner fix --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(w.spawned.length).toBe(1)
  expect(w.spawned[0]?.prompt).toContain('owner fix')
  // One harness worker ends: the waiting one starts.
  await $.turn.complete({ agentId: 'x1', reason: 'answer', answer: 'State: failed\nSummary: no.', durationMs: 1, isAborted: false, turnId: 'tx' } as never)
  expect(w.spawned.length).toBe(2)
  expect(w.spawned[1]?.prompt).toContain('fourth')
})

test('a worker\'s question puts its row in waiting for you with one toast; the owner\'s answer in the pane goes to that worker', async ($, on) => {
  const w = world(on)
  tools(on)
  await working($, w)
  const toasts = w.toasts.length
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: 'State: waiting for you\nSummary: Should add() also take floats?\nBranch: none', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  expect(await status($)).toContain(`${ID} code waiting for you: fix add so it returns the sum - Should add() also take floats?`)
  expect(w.toasts.length).toBe(toasts + 1)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.input({ key: `answer-${ID}`, text: 'yes, floats too' })
  await ui.unmount()
  const wake = w.sent.at(-1)?.text ?? ''
  expect(wake).toContain(`KISS-MINI answer ${ID}`)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: wake } as never)
  const toWorker = w.sent.at(-1)
  expect(toWorker?.to).toContain('w1')
  expect(toWorker?.text).toContain('yes, floats too')
  expect(await status($)).toContain(`${ID} code working`)
  // The same worker goes on and reports again.
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: READY, durationMs: 1, isAborted: false, turnId: 't2' } as never)
  expect(await status($)).toContain(`${ID} code ready`)
})

for (const refused of [false, true]) {
  test(`a worker's permission question waits for the owner until its tool call ends (${refused ? 'refused' : 'allowed'}), and the time limit starts new`, async ($, on) => {
    const w = world(on)
    const calls = openCalls(on)
    await started($, w)
    w.agents = listed('running')
    const [toasts, sent] = [w.toasts.length, w.sent.length]
    const call = $.tool.call({ tool: 'Bash', command: 'touch /tmp/asked.txt', agentId: 'w1' } as never)
    await w.clock.settle()
    await asks($, 'Bash', { command: `touch ${'x'.repeat(300)}`, description: 'Create it' })
    const want = `asks permission for Bash: touch ${'x'.repeat(194)}`
    expect(entry(w, ID)).toMatchObject({ state: 'waiting for you', report: want })
    await w.clock.advance(20_000)
    expect(w.toasts.length).toBe(toasts + 1)
    expect(w.sent.length).toBe(sent + 1)
    const lines = (w.sent.at(-1)?.text ?? '').split('\n')
    expect(lines).toContain('State: waiting for you')
    expect(lines).toContain(`Summary: ${want}`)
    expect(lines).toContain('Answer: the owner allows or refuses it in the host session: claude attach s1')
    expect(lines).toContain('Full log: none')
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: want })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /claude attach s1/ })).toBeDefined()
    await ui.unmount()

    entry(w, ID).claimed -= 90 * 60_000
    await w.clock.advance(60_000)
    expect(entry(w, ID).state).toBe('waiting for you')
    calls.end(refused)
    await call.catch(() => undefined)
    expect(entry(w, ID)).toMatchObject({ state: 'working', claimed: w.clock.now() })
    expect([entry(w, ID).wait, entry(w, ID).report]).toEqual([undefined, undefined])
  })
}

test('a permission question stays while other calls of the worker end; it ends with the last call of its tool', async ($, on) => {
  const w = world(on)
  const calls = openCalls(on)
  await started($, w)
  const open = [['Grep', { pattern: 'x' }], ['Read', { file_path: '/a' }], ['Read', { file_path: '/etc/hosts' }]]
    .map(([tool, arg]) => $.tool.call({ tool, ...(arg as object), agentId: 'w1' } as never))
  await w.clock.settle()
  await asks($, 'Read', { file_path: '/etc/hosts' })
  expect(entry(w, ID).report).toBe('asks permission for Read: /etc/hosts')
  for (const [i, state] of ['waiting for you', 'waiting for you', 'working'].entries()) {
    calls.end()
    await open[i]
    expect(entry(w, ID).state).toBe(state)
  }
})

test('a permission question of an agent that is no worker, or of a stopped worker, changes no task', async ($, on) => {
  const w = world(on)
  tools(on)
  await started($, w)
  await asks($, 'Bash', { command: 'ls' }, 'someone')
  expect(entry(w, ID).state).toBe('working')
  await ownerStop($, w)
  const sent = w.sent.length
  await asks($, 'Bash', { command: 'ls' })
  expect(entry(w, ID)).toMatchObject({ state: 'failed', report: 'stopped' })
  expect(w.sent.length).toBe(sent)
})

test('a worker that ends its turn on its own background test stays working, and its next turn end is the one report', async ($, on) => {
  const w = world(on)
  await started($, w)
  const sent = w.sent.length
  w.agents = listed('running')
  await turnEnds($, 'The tests run in the background.')
  expect(entry(w, ID).state).toBe('working')
  await w.clock.advance(1_000)
  w.agents = listed('waiting')
  await w.clock.advance(10 * 60_000)
  expect(entry(w, ID).state).toBe('working')
  await $.turn.start({ agentId: 'w1', text: '[SYSTEM NOTIFICATION - NOT USER INPUT]', turnId: 't2' })
  w.agents = listed('running')
  await w.clock.advance(30_000)
  // The host's timer runs while the report's git calls do: the first turn's words are not a second report.
  w.agents = listed('completed')
  w.onRevList = () => w.clock.advance(5_000)
  await turnEnds($, READY, 't2')
  await w.clock.advance(30_000)
  expect(entry(w, ID).state).toBe('ready')
  expect(w.sent.length).toBe(sent + 1)
  expect(w.sent.at(-1)?.text).toContain('State: ready')
})

for (const [kind, args, state] of [['code', 'fix add so it returns the sum --base main', 'failed'], ['question', 'ask why?', 'done']] as const) {
  test(`a ${kind} worker that ends with no State line and no background work ends ${state}`, async ($, on) => {
    const w = world(on)
    await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
    await $.command.run({ command: 'kiss:kiss-mini', args } as never)
    await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
    await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
    w.agents = listed('running')
    await turnEnds($, 'Because add subtracts.')
    w.agents = listed('completed')
    await w.clock.advance(10_000)
    expect(entry(w, ID)).toMatchObject({ state, report: 'Because add subtracts.' })
  })
}

test('a turn with no State line after a ready report leaves the task ready', async ($, on) => {
  const w = world(on)
  await handoff($, w, true)
  const sent = w.sent.length
  await $.turn.start({ agentId: 'w1', text: '[SYSTEM NOTIFICATION - NOT USER INPUT]', turnId: 't2' })
  await turnEnds($, 'The background test passed.', 't2')
  w.agents = listed('completed')
  await w.clock.advance(10_000)
  expect(entry(w, ID).state).toBe('ready')
  expect(w.sent.length).toBe(sent)
})

test('a stopped worker\'s turn end on background work is no late report; its last one is', async ($, on) => {
  const w = world(on)
  await started($, w)
  await ownerStop($, w)
  const sent = w.sent.length
  await turnEnds($, 'The tests run in the background.')
  w.agents = listed('waiting')
  await w.clock.advance(10_000)
  expect(w.sent.length).toBe(sent)
  await $.turn.start({ agentId: 'w1', text: '[SYSTEM NOTIFICATION - NOT USER INPUT]', turnId: 't2' })
  await turnEnds($, 'I stopped with two tests left.', 't2')
  w.agents = listed('completed')
  await w.clock.advance(10_000)
  expect(w.sent.length).toBe(sent + 1)
  expect(w.sent.at(-1)?.text).toContain('Summary: I stopped with two tests left.')
})

test('/kiss-mini stop on a working task stops its worker and marks it failed as stopped', async ($, on) => {
  const w = world(on)
  const ran: string[] = []
  on('tool.call', ($, e) => (ran.push(String(e.tool)), { result: {}, text: 'ok' }) as never)
  await working($, w)
  const r = await $.command.run({ command: 'kiss:kiss-mini', args: `stop ${ID}` } as never)
  expect(r.text).toContain(ID)
  expect(w.spawned.length).toBe(1)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(await status($)).toContain(`${ID} code failed: fix add so it returns the sum - stopped`)
  const denied = await $.tool.call({ tool: 'Read', file_path: 'calc.py', agentId: 'w1' } as never)
  expect(JSON.stringify(denied)).toContain('kiss-mini: this task was stopped (stopped). Make no more tool calls; end now.')
  expect(JSON.stringify(denied)).not.toContain('owner')
  expect(ran).toEqual([])
  // Its last answer changes nothing.
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: READY, durationMs: 1, isAborted: false, turnId: 't2' } as never)
  expect(await status($)).toContain(`${ID} code failed`)
})

test('a code task past 90 minutes is stopped as timed out', async ($, on) => {
  const w = world(on)
  tools(on)
  await working($, w)
  await w.clock.advance(89 * 60_000)
  expect(await status($)).toContain(`${ID} code working`)
  await w.clock.advance(2 * 60_000)
  expect(await status($)).toContain(`${ID} code failed: fix add so it returns the sum - timed out after 90 minutes`)
})

test('a stop by the limit tells the sender how far the task came: stage, branch with its commits, uncommitted files, worktree', async ($, on) => {
  const w = world(on)
  tools(on)
  await started($, w)
  w.ahead = 2
  w.dirty = ' M calc.py\n?? notes.md\n?? .codegraph/\n'
  await w.clock.advance(91 * 60_000)
  const lines = (w.sent.at(-1)?.text ?? '').split('\n')
  expect(lines).toContain('Summary: timed out after 90 minutes')
  const at = lines.indexOf('Last stage: worker started')
  expect(lines.slice(at, at + 4)).toEqual(['Last stage: worker started', `Branch: mini/${ID} (2 commits)`, 'Uncommitted: calc.py, notes.md', `Worktree: ${WT}`])
})

for (const [stage, opts, broken] of [['claimed', { hang: ['worktree add'] }, false], ['worktree made', {}, true]] as const) {
  test(`a start that throws tells the sender its last stage: ${stage}`, async ($, on) => {
    const w = world(on, { hang: [...((opts as { hang?: string[] }).hang ?? [])] })
    if (broken) w.spawnThrows = () => {}
    await handoff($, w, true)
    expect((w.sent.at(-1)?.text ?? '').split('\n')).toContain(`Last stage: ${stage}`)
  })
}

test('an owner\'s stop of a clean worktree says Uncommitted: none', async ($, on) => {
  const w = world(on)
  await started($, w)
  await ownerStop($, w)
  expect(entry(w, ID)).toMatchObject({ state: 'failed', report: 'stopped' })
  expect((w.sent.at(-1)?.text ?? '').split('\n')).toContain('Uncommitted: none')
})

for (const [how, opts] of [['throw', { hang: ['rev-list', 'status'] }], ['exit 128', { fail: { 'rev-list': { exitCode: 128 }, status: { exitCode: 128 } } }]] as const) {
  test(`a stop whose git calls ${how} still ends the task and says unknown for what git did not give`, async ($, on) => {
    const w = world(on, opts as Opts)
    await started($, w)
    await ownerStop($, w)
    expect(entry(w, ID)).toMatchObject({ state: 'failed', stopped: true })
    const lines = (w.sent.at(-1)?.text ?? '').split('\n')
    expect(lines).toContain(`Branch: mini/${ID} (unknown commits)`)
    expect(lines).toContain('Uncommitted: unknown')
  })
}

test('a report after the stop is saved and sent once, marked late; the task stays failed and Discard is offered', async ($, on) => {
  const w = world(on)
  tools(on)
  await started($, w)
  await w.clock.advance(91 * 60_000)
  const sent = w.sent.length
  for (const turnId of ['t2', 't3']) {
    await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: READY, durationMs: 1, isAborted: false, turnId } as never)
  }
  expect(w.sent.length).toBe(sent + 1)
  const lines = (w.sent.at(-1)?.text ?? '').split('\n')
  expect(lines[0]).toBe('late report, after its stop: timed out after 90 minutes')
  expect(lines).toContain('State: failed')
  expect(lines).toContain(`Full log: /repo/.kiss/mini/${ID}/report.md`)
  const file = w.files[`/repo/.kiss/mini/${ID}/report.md`] ?? ''
  expect(file.split('\n')[0]).toBe('late report, after its stop: timed out after 90 minutes')
  expect(file).toContain(READY)
  expect(entry(w, ID)).toMatchObject({ state: 'failed', report: 'timed out after 90 minutes', worktree: WT, branch: `mini/${ID}` })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
  await ui.unmount()
})

test('a stop that lands while the report is written: the report is sent as a late one', async ($, on) => {
  const w = world(on)
  await started($, w)
  w.onRevList = () => Object.assign(entry(w, ID), { state: 'failed', report: 'stopped', stopped: true })
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: READY, durationMs: 1, isAborted: false, turnId: 't2' } as never)
  expect(entry(w, ID)).toMatchObject({ state: 'failed', report: 'stopped' })
  expect(w.sent.filter(s => s.text.startsWith('late report, after its stop: stopped\n')).length).toBe(1)
})

test('a stopped worker that ends with no words sends no late report', async ($, on) => {
  const w = world(on)
  await started($, w)
  await ownerStop($, w)
  const sent = w.sent.length
  await $.turn.complete({ agentId: 'w1', reason: 'aborted', answer: ' \n', durationMs: 1, isAborted: true, turnId: 't2' } as never)
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: '', durationMs: 1, isAborted: false, turnId: 't3' } as never)
  await w.clock.advance(5_000)
  expect(w.sent.length).toBe(sent)
})

test('RACE: a stop that arrives while a worker tool call runs stays a stop', async ($, on) => {
  const w = world(on)
  let release: () => void = () => {}
  on('tool.call', () => new Promise(res => { release = () => res({ result: {}, text: 'ok' }) }) as never)
  await working($, w)
  const call = $.tool.call({ tool: 'Bash', command: 'python3 long.py', agentId: 'w1' } as never)
  await w.clock.settle()
  await $.command.run({ command: 'kiss:kiss-mini', args: `stop ${ID}` } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('failed')
  release()
  await call
  expect([w.store[`kiss-mini/task/${ID}`].state, w.store[`kiss-mini/task/${ID}`].stopped]).toEqual(['failed', true])
})

test('RACE: an answer to a permission wait is not lost when the task changes during a tool call (timeout)', async ($, on) => {
  const w = world(on)
  let release: () => void = () => {}
  on('tool.call', () => new Promise(res => { release = () => res({ result: {}, text: 'ok' }) }) as never)
  await working($, w)
  const call = $.tool.call({ tool: 'Bash', command: 'python3 long.py', agentId: 'w1' } as never)
  await w.clock.settle()
  w.store[`kiss-mini/task/${ID}`].claimed -= 90 * 60_000                 // a real advance of 91 minutes with a call open is slow
  await w.clock.advance(60_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('failed')
  release()
  await call
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('failed')
})

test('ORPHAN: a working owner task of a host that is gone does not hold the owner slot forever', async ($, on) => {
  const orphan = { id: 'old1', kind: 'code', title: 'old', sender: 's0', cwd: '/repo', state: 'working', started: NOW - 3600_000, claimed: NOW - 3600_000, host: 'dead-host', agentId: 'gone', base: 'main', branch: 'mini/old1', worktree: '/tmp/old1' }
  const queued = { id: 'new1', kind: 'code', title: 'new', sender: 's0', cwd: '/repo', state: 'working', started: NOW, base: 'main', branch: 'mini/new1', worktree: '/tmp/new1' }
  const w = world(on, { store: { 'kiss-mini/task/old1': orphan, 'kiss-mini/task/new1': queued } })
  w.session = 'h2'
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  await w.clock.advance(2 * 60_000)
  expect(w.store['kiss-mini/task/old1'].state).not.toBe('working')
  expect(w.spawned.length).toBe(1)
})

test('ORPHAN: two live hosts run side by side: neither stops the other\'s worker nor takes its ready task or watch', async ($, on) => {
  const store = {
    'kiss-mini/task/a1': other('a1', 'h1'),
    'kiss-mini/task/a2': other('a2', 'h1', { state: 'ready', ahead: 1 }),
    'kiss-mini/task/a3': other('a3', 'h1', { kind: 'watch', state: 'watching', target: 'pr 1', watch: 'pr', next: NOW + 3_600_000 }),
    ...seedHosts,
  }
  const w = world(on, { store })
  w.session = 'h2'
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  // h1 beats every minute; h2's own beat key comes from its start and its timer.
  for (let i = 0; i < 5; i++) {
    await w.clock.advance(60_000)
    w.store['kiss-mini/beat/h1'] = { beat: w.clock.now() }
  }
  expect(w.store['kiss-mini/task/a1']).toMatchObject({ state: 'working', host: 'h1' })
  expect(w.store['kiss-mini/task/a2'].host).toBe('h1')
  expect(w.store['kiss-mini/task/a3'].host).toBe('h1')
  expect(w.store['kiss-mini/beat/h2']).toBeDefined()
})

test('a hand-off from a run worktree starts the host in the main checkout; one from a folder in no repository, in that folder', async ($, on) => {
  const w = world(on, { delivered: false, cwd: '/repo/.kiss/worktrees/run9', common: '/repo' })
  await $.session.start({ cwd: '/repo/.kiss/worktrees/run9', surface: 'terminal', isInteractive: true } as never)
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief: HANDOFF_BRIEF, base: 'kiss-run', return: true } as never)
  expect(w.hostCwds).toEqual(['/repo'])
  w.noRepo.push('/repo/.kiss/worktrees/run9')
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'question', title: 'why', brief: 'Summary: why?' } as never)
  expect(w.hostCwds).toEqual(['/repo', '/repo/.kiss/worktrees/run9'])
})

test('a host whose own folder is gone ends its beat, so a hand-off starts a new host, which takes over its open tasks', async ($, on) => {
  const w = world(on, { store: { 'kiss-mini/task/a1': other('a1', 's1') } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect([w.store['kiss-mini/host']?.sessionId, 'kiss-mini/beat/s1' in w.store]).toEqual(['s1', true])
  w.ownGone = true
  await w.clock.advance(60_000)
  expect(['kiss-mini/host', 'kiss-mini/beat/s1'].filter(k => k in w.store)).toEqual([])
  await w.clock.advance(5 * 60_000)
  expect(['kiss-mini/host', 'kiss-mini/beat/s1'].filter(k => k in w.store)).toEqual([])

  // The next sender has its own folder: with no host's beat it sends to none and starts one.
  w.ownGone = false
  w.session = 'c1'
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  expect([w.sent.length, w.hostCwds]).toEqual([0, ['/repo']])
  w.session = 'h2'
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(w.spawned.at(-1)?.prompt).toContain('why?')
  expect(w.store['kiss-mini/task/a1']).toMatchObject({ state: 'failed', report: 'its host session ended' })
})

test('a host whose own folder is gone leaves the beat of the host that came after it', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  w.store['kiss-mini/host'] = { sessionId: 'h2', beat: NOW }
  w.store['kiss-mini/beat/h2'] = { sessionId: 'h2', beat: NOW }
  w.ownGone = true
  await w.clock.advance(60_000)
  expect(w.store['kiss-mini/host']).toMatchObject({ sessionId: 'h2' })
  expect(Object.keys(w.store).filter(k => k.startsWith('kiss-mini/beat/'))).toEqual(['kiss-mini/beat/h2'])
})

// The engine passes a throw beneath the mod as "no implementation for <the call>": that is the error's text here.
for (const [step, hang, words] of [
  ['the worktree step', ['worktree add'], /no implementation for process\.run/],
  ['the spawn, after the worktree was made', [], /no implementation for agent\.spawn/],
] as const) {
  test(`a throw in ${step} ends the task failed at once with its words, sent to the sender; Discard is offered`, async ($, on) => {
    const w = world(on, { hang: [...hang] })
    w.spawnThrows = () => {}
    await handoff($, w, true)
    const t = w.store[`kiss-mini/task/${ID}`]
    expect(t.state).toBe('failed')
    expect(t.report).toMatch(words)
    expect([t.worktree, t.branch]).toEqual([WT, `mini/${ID}`])
    const back = w.sent.filter(s => s.text.includes('State: failed'))
    expect(back.length).toBe(1)
    expect(back[0]?.text).toMatch(words)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
    await ui.unmount()
  })
}

test('the worktree add of a worker gets 10 minutes, as a large repository needs more than the engine\'s 30 s', async ($, on) => {
  const w = world(on)
  await handoff($, w, false)
  expect(w.addLimits).toEqual([600_000])
})

test('a spawn that throws after the owner\'s stop leaves the stop as it is, with no second message', async ($, on) => {
  const w = world(on)
  w.spawnThrows = () => Object.assign(w.store[`kiss-mini/task/${ID}`], { state: 'failed', report: 'stopped', stopped: true })
  await handoff($, w, true)
  expect(w.store[`kiss-mini/task/${ID}`]).toMatchObject({ state: 'failed', report: 'stopped' })
  expect(w.sent.length).toBe(1)
})

test('a worktree add git refuses is sent to a sender that asked for a return', async ($, on) => {
  const w = world(on, { fail: { worktree: { stderr: 'fatal: invalid reference: kiss-run' } } })
  await handoff($, w, true)
  expect(w.sent.filter(s => s.text.includes('Summary: fatal: invalid reference: kiss-run')).length).toBe(1)
})

test('ORPHAN: a host with no beat for HOST_GONE loses its worker, ready task and watch; its stale beat key goes', async ($, on) => {
  const store = {
    'kiss-mini/task/a1': other('a1', 'h1'),
    'kiss-mini/task/a2': other('a2', 'h1', { state: 'ready', ahead: 1 }),
    'kiss-mini/task/a3': other('a3', 'h1', { kind: 'watch', state: 'watching', target: 'pr 1', watch: 'pr', next: NOW + 3_600_000 }),
    ...seedHosts,
  }
  const w = world(on, { store })
  w.session = 'h2'
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  await w.clock.advance(2 * 60_000)
  expect(w.store['kiss-mini/task/a1'].state).toBe('working')
  await w.clock.advance(2 * 60_000)
  expect(w.store['kiss-mini/task/a1']).toMatchObject({ state: 'failed', report: 'its host session ended' })
  expect(w.store['kiss-mini/task/a2'].host).toBe('h2')
  expect(w.store['kiss-mini/task/a3'].host).toBe('h2')
  expect(w.store['kiss-mini/beat/h1']).toBeUndefined()
})

test('a stopped task with return set sends its report to the sender; a refused send is no error', async ($, on) => {
  const w = world(on, { store: { 'kiss-mini/task/a1': other('a1', 's1', { return: true, sender: 'c9', log: '/tmp/kiss-mini/a1/report.md' }) } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  await w.clock.advance(91 * 60_000)
  expect(w.store['kiss-mini/task/a1'].state).toBe('failed')
  expect(JSON.stringify(w.sent.at(-1))).toContain('c9')
  expect(w.sent.at(-1)?.text).toContain('State: failed')
  expect(w.sent.at(-1)?.text).toContain('timed out after 90 minutes')
})

test('a stopped task with no log sends Full log: none and saves no log', async ($, on) => {
  const w = world(on, { store: { 'kiss-mini/task/a3': other('a3', 's1', { return: true, sender: 'c9' }) } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  await w.clock.advance(91 * 60_000)
  expect(w.sent.at(-1)?.text).toContain('Full log: none')
  expect(w.store['kiss-mini/task/a3'].log).toBeUndefined()
})

test('a stopped task whose report send is refused still ends failed', async ($, on) => {
  const w = world(on, { delivered: false, store: { 'kiss-mini/task/a2': other('a2', 's1', { return: true, sender: 'c9' }) } })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  await w.clock.advance(91 * 60_000)
  expect(w.store['kiss-mini/task/a2'].state).toBe('failed')
})

test('TIMEOUT: an owner answer after 91 minutes of waiting does not stop the worker at once', async ($, on) => {
  const w = world(on)
  tools(on)
  await working($, w)
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: 'State: waiting for you\nSummary: floats too?\nBranch: none', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await w.clock.advance(91 * 60_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('waiting for you')
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: `KISS-MINI answer ${ID} ${w.store[`kiss-mini/task/${ID}`].key}\nyes` } as never)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('working')
  await w.clock.advance(61_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('working')
})

test('ANSWER: a model-written peer message (no plugin) is not taken as the owner answer', async ($, on) => {
  const w = world(on)
  tools(on)
  await working($, w)
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: 'State: waiting for you\nSummary: may I also rewrite mul()?\nBranch: none', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await $.session.receive({ origin: { kind: 'peer' }, text: `KISS-MINI answer ${ID}\nyes, rewrite mul too` } as never)
  expect(w.sent.some(m => m.to === 'w1' || JSON.stringify(m.to).includes('w1'))).toBe(false)
})

test('a question leaves no worktree; the pane names the full text; no State line on a question is done', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: 'Because add subtracts.', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await w.clock.advance(5_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('done')
  expect(git(w).some(line => line.includes('worktree'))).toBe(false)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /full text: \/repo\/\.kiss\/mini\/.*report\.md/ })).toBeDefined()
  await ui.unmount()
})

test('a host that cannot start fails the task with claude\'s words: the reply says failed, never started', async ($, on) => {
  const w = world(on, { delivered: false, fail: { claude: { stderr: 'Workspace not trusted.' } } })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  for (const args of ['ask why?', 'fix add --base main', 'watch pr 7']) {
    const r = await $.command.run({ command: 'kiss:kiss-mini', args } as never)
    expect(r.text?.startsWith('failed: could not start a host: Workspace not trusted.')).toBe(true)
    expect(r.text).not.toMatch(/started/)
  }
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('failed')
})

test('a hand-off when no host can start: the tool result says failed with the reason, never started; the task is failed', async ($, on) => {
  const w = world(on, { delivered: false, fail: { claude: { stderr: 'Workspace not trusted.' } } })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  for (const call of [{ kind: 'bug', title: 'add subtracts', brief: HANDOFF_BRIEF, base: 'kiss-run', return: true },
    { kind: 'question', title: 'why', brief: 'Summary: why?' }, { kind: 'watch', title: 'ci', brief: '', target: 'run 9' }]) {
    const r = (await $.tool.call({ tool: 'mcp__kiss__handoff', ...call } as never)) as { result: string }
    expect(r.result.startsWith('failed: could not start a host: Workspace not trusted.')).toBe(true)
    expect(r.result).not.toMatch(/started/)
  }
  expect(Object.values(w.store).filter((t: any) => t?.kind).map((t: any) => t.state)).toEqual(['failed', 'failed', 'failed'])
})

test('a claude run that throws fails the task with its words: one task, the skill does not run, no later host runs it', async ($, on) => {
  const w = world(on, { delivered: false, hang: ['claude'] })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  const r = await $.command.run({ command: 'kiss:kiss-mini', args: 'ask what does calc.py do?' } as never)
  expect(r.text).toContain('could not start a host: ')
  expect(Object.keys(w.store).filter(k => k.startsWith('kiss-mini/task/'))).toEqual([`kiss-mini/task/${ID}`])
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('failed')
  expect(w.store[`kiss-mini/task/${ID}`].report).toMatch(/^could not start a host: ./)

  // A host that starts later finds no task to run.
  w.session = 'h2'
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(w.spawned.length).toBe(0)
})

test('a harness task offers only Discard; merged into its base by the harness, it ends done and its worktree goes', async ($, on) => {
  const w = world(on)
  await handoff($, w, false)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  for (const key of ['merge', 'push', 'pr']) expect(await ui.find({ key: `${key}-${ID}` })).toBeUndefined()
  expect(await ui.find({ key: `discard-${ID}` })).toBeDefined()
  await ui.unmount()
  w.merged = true
  await w.clock.advance(60_000)
  expect(w.store[`kiss-mini/task/${ID}`].state).toBe('done')
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
})

test('a hand-off watch returns its end to the sender', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'watch', title: 'CI', brief: 'watch CI', target: 'run 123', return: true } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  w.gh.run = 'completed success'
  await w.clock.advance(60_000)
  const back = w.sent.filter(m => !m.text.startsWith('KISS-MINI'))
  expect(back.length).toBe(1)
  expect(back[0]?.text).toContain('State: done')
  expect(back[0]?.text).toContain('Summary: passed')
})

test('a Draft PR that fails at gh says the branch was pushed', async ($, on) => {
  const w = world(on, { fail: { gh: { stderr: 'HTTP 422' } } })
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `pr-${ID}` })
  expect(w.toasts.at(-1)).toContain('pushed; draft PR failed: HTTP 422')
  await ui.unmount()
})

test('the host denies a worker\'s GitHub write tools of an MCP server', async ($, on) => {
  const w = world(on)
  tools(on)
  await ready($, w)
  const r = await $.tool.call({ tool: 'mcp__github__create_pull_request', title: 'x', agentId: 'w1' } as never)
  expect(JSON.stringify(r)).toContain('writes to GitHub')
})

test('a question may not write a file, and its commands leave no Python or pytest cache', async ($, on) => {
  const w = world(on)
  const ran: string[] = []
  on('tool.call', ($, e) => (ran.push(String((e as { command?: string }).command ?? e.tool)), { result: {}, text: 'ok' }) as never)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask does pytest pass?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  const r = await $.tool.call({ tool: 'Write', file_path: '/repo/x.py', content: 'x', agentId: 'w1' } as never)
  expect(JSON.stringify(r)).toContain('changes no file')
  expect(JSON.stringify(r)).not.toContain('only in its worktree')
  await $.tool.call({ tool: 'Bash', command: 'pytest -q', agentId: 'w1' } as never)
  // A git read in its checkout runs (its git writes: the tests on ONLY_READS).
  await $.tool.call({ tool: 'Bash', command: 'git -C /repo log', agentId: 'w1' } as never)
  const quiet = `export PYTHONDONTWRITEBYTECODE=1 PYTEST_ADDOPTS="-p no:cacheprovider"; cd '/repo' && `
  // The brief names the whole prefix; a command that holds it is left as it is.
  expect(w.spawned[0]?.prompt).toContain(`\nBash: ${quiet.replace("'/repo'", "'<Checkout>'")}<command>\n`)
  await $.tool.call({ tool: 'Bash', command: `${quiet}ls`, agentId: 'w1' } as never)
  expect(ran).toEqual([`${quiet}pytest -q`, `${quiet}git -C /repo log`, `${quiet}ls`])
})
