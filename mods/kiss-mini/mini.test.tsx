import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const BAND = {
  plugin: 'kiss',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isWorking: false, maxRows: 12, bodyColumns: 100, scroll: { offset: 0, bodyRows: 12 }, view: {} },
} as const
// 2 Nov 2026, 14:30:05 UTC: the task id is 1102-143005.
const NOW = Date.UTC(2026, 10, 2, 14, 30, 5)
const ID = '1102-143005'
// The exclude append's script, as a real sh ran it on real files (a Latin-1 byte with no final newline, no info/ folder,
// a folder in the file's place): a test has no process to run it, so the fake takes only this text. A change re-runs that check.
// The check that a folder's git entry resolves (deliverOnce), as the mod sends it to sh.
const GIT_ENTRY = 'cd "$1" && { test -d .git || test -e "$(sed -n "s/^gitdir: //p" .git)"; }'
const APPEND = 'mkdir -p "${1%/*}" && { [ -s "$1" ] && [ -n "$(tail -c 1 "$1")" ] && echo >> "$1"; echo .kiss/ >> "$1"; }'

/** The engine beneath the mod: one session that is both the sender and the host. */
type Opts = {
  delivered?: boolean
  branch?: string
  fail?: Record<string, { stdout?: string; stderr?: string; exitCode?: number }>
  store?: Record<string, unknown>
  /** argv[0] values, or git verbs as `branch -D`, whose run rejects, as a timed-out or missing command does. */
  hang?: string[]
  tmp?: string
  cwd?: string
  /** What `claude plugin list --json` answers: the installed plugins. */
  plugins?: { id: string; enabled: boolean; installPath: string; readFromFolder?: string }[]
  /** The checkout has a CodeGraph index: `codegraph status <it>` names it as its project. */
  indexed?: boolean
  /** The text `codegraph status` prints colour codes, as with FORCE_COLOR or CI set (the mod reads only `status -j`). */
  colour?: boolean
  /** What `codegraph status -j` names: its projectPath (default: top) and its worktreeMismatch. */
  project?: string
  mismatch?: unknown
  /** The repo's root, as `git rev-parse --show-toplevel` answers it (default: cwd). */
  top?: string
  /** How long `codegraph explore` (the seed) takes, on the mock clock. */
  seedMs?: number
  /** The main checkout: the work tree of the repository's common git folder (default: top). */
  common?: string
  /** The repository's git folder, as `--git-common-dir` answers it (default: `<common>/.git`; a submodule's is in its superproject's .git). */
  gitDir?: string
}
function world(on: On, { delivered = true, branch = 'main', fail = {}, store, hang = [], tmp = '/tmp/', cwd = '/repo', plugins = [], indexed = false, colour = false, top = cwd, seedMs = 0, common = top, project = top, mismatch = null, gitDir = `${common}/.git` }: Opts = {}) {
  const w = {
    session: 's1',
    branch,
    /** A merge under way in the checkout (MERGE_HEAD): the owner's own, or a failed merge's. */
    merging: false,
    /** The task's branch is in its base (merged by the harness or by hand). */
    merged: false,
    /** Commits on the worker's branch past its base, and what `git status --porcelain` says in its worktree. */
    ahead: 1,
    dirty: '',
    /** What status prints with status.showUntrackedFiles=all (files, not folders) when the call does not ask for normal. */
    dirtyAll: undefined as string | undefined,
    clock: undefined as unknown as ReturnType<typeof mock.clock>,
    /** What `gh pr view` and `gh run view` answer, and the clock time of each gh call. */
    gh: { pr: 'OPEN', run: 'in_progress ' },
    ghAt: [] as number[],
    models: 0,
    opened: [] as string[],
    /** What `$.agent.list()` answers: the host's agents and where each loop stands. */
    agents: [] as { id: string; description: string; type: string; status: string }[],
    store: {} as Record<string, any>,
    sent: [] as { to: string; text: string }[],
    spawned: [] as { prompt: string; subagentType?: string; cwd?: string }[],
    runs: [] as string[][],
    toasts: [] as string[],
    files: {} as Record<string, string>,
    commands: [] as string[],
    /** The store's reads throw, as a store that is gone does. */
    storeDown: false,
    /** Folders that no longer exist: a git -C there fails as git does. */
    gone: [] as string[],
    /** Folders that exist but hold no repository (no .git): git there fails as git does. */
    noRepo: [] as string[],
    /** Linked worktrees whose .git file names a git folder that is gone (their main checkout deleted). */
    dangling: [] as string[],
    /** The task's branch is already deleted: `git branch --list` names nothing. */
    branchGone: false,
    /** Each branch a worktree has checked out: its worktree's path, from `worktree add` until its `worktree remove`. */
    checkedOut: {} as Record<string, string>,
    /** What `git worktree list --porcelain` prints. */
    worktrees: '',
    /** The stdin each `codegraph init` got: '' is closed at once. */
    initStdin: [] as (string | undefined)[],
    /** The repo ignores `.kiss/` (its .gitignore): `git check-ignore` says so whatever the exclude file holds. */
    ignored: true,
    /** A folder stands where the exclude file goes: its read and its write fail. */
    excludeFolder: false,
    /** This session's own folder is deleted: a run with no cwd rejects, as the engine does (a live spike, 21 Dec). */
    ownGone: false,
    /** Runs inside the next `git rev-list`: what lands while a report is written. */
    onRevList: undefined as (() => unknown) | undefined,
    /** The time limit each `git worktree add` got. */
    addLimits: [] as (number | undefined)[],
    /** The folder each `claude --bg` started in. */
    hostCwds: [] as (string | undefined)[],
    /** The spawn of a worker throws, after this. */
    spawnThrows: undefined as (() => void) | undefined,
    /** The task's base branch is deleted: `git merge-base` with it exits 128 and `git branch --list` names nothing. */
    baseGone: false,
    /** The local branches that hold the asked commit, as `git for-each-ref --contains` lists them. */
    holders: '',
    /** Each file the mod wrote, with whether `.kiss/` was in the exclude file by then. */
    writes: [] as [string, boolean][],
    /** The git folder has no info/ folder (an empty `git init` template): an append there fails unless it makes the folder. */
    noInfo: false,
  }
  w.clock = mock.clock(on, { now: NOW })
  // The store in memory, readable by the test: the ledger is the contract every session reads.
  const mem: Record<string, unknown> = JSON.parse(JSON.stringify(store ?? {}))
  w.store = mem
  on('store.get', ($, e) => ({ value: mem[e.key] }) as never)
  on('store.set', ($, e) => ((mem[e.key] = JSON.parse(JSON.stringify(e.value))), { value: undefined }) as never)
  on('store.delete', ($, e) => (delete mem[e.key], { value: undefined }) as never)
  on('store.keys', () => {
    if (w.storeDown) throw new Error('store down')
    return { value: Object.keys(mem) } as never
  })
  mock.env(on, { KISS_MINI_HOST: '1', TMPDIR: tmp })
  on('session.id', () => ({ value: w.session }))
  on('session.cwd', () => ({ value: cwd }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('command.register', ($, e) => (w.commands.push(e.name), { value: { command: e.name } }) as never)
  on('session.send', ($, e) => {
    w.sent.push({ to: e.to, text: e.text })
    return delivered ? { isDelivered: true } : { isDelivered: false, reason: 'no live session' }
  })
  on('agent.spawn', ($, e) => {
    // Beneath the plugins the spawn is the Agent tool's call, spelled as the tool takes it.
    const call = e as unknown as { prompt: string; subagent_type?: string; cwd?: string }
    if (w.spawnThrows) {
      w.spawnThrows()
      throw new Error('spawn failed')
    }
    w.spawned.push({ prompt: call.prompt, subagentType: call.subagent_type, cwd: call.cwd })
    return { model: 'sonnet', agentId: `w${w.spawned.length}` }
  })
  on('process.run', async ($, e) => {
    w.runs.push([...e.argv])
    if (w.ownGone && !e.init?.cwd) throw new Error(`kiss: $.process.run(${e.argv[0]}) failed to start: ENOENT: no such file or directory, posix_spawn '${e.argv[0]}'`)
    if (e.argv.includes('--bg')) w.hostCwds.push(e.init?.cwd)
    if (e.argv[3] === 'worktree' && e.argv[4] === 'add') w.addLimits.push(e.init?.timeoutMs)
    if (e.argv[0] === 'codegraph' && e.argv[1] === 'explore' && seedMs) await w.clock.advance(seedMs)
    // `hang` and `fail` name a command by `<verb> <next word>`, `<verb>`, argv[0] or `--git-common-dir`, checked first: a test
    // can make any command time out or fail.
    const keys = [`${e.argv[3]} ${e.argv[4]}`, e.argv[3] ?? '', e.argv[0] ?? '', ...(e.argv.includes('--git-common-dir') ? ['--git-common-dir'] : [])]
    if (keys.some(k => hang.includes(k))) throw new Error(`${e.argv[0]}: timed out after 120000 ms`)
    const bad = keys.map(k => fail[k]).find(Boolean)
    if (bad && e.argv[3] === 'merge') w.merging = true
    if (bad) return { value: { exitCode: bad.exitCode ?? 1, stdout: bad.stdout ?? '', stderr: bad.stderr ?? '', isStdoutTruncated: false, isStderrTruncated: false } }
    // `sh -c GIT_ENTRY sh <dir>`, as a real sh answers it: exit 1 for a missing folder, one with no .git, or a .git file whose
    // gitdir names a folder that is gone (its main checkout deleted); 0 for a .git folder or a .git file that resolves.
    if (e.argv[0] === 'sh' && e.argv[2] === GIT_ENTRY) {
      const dir = e.argv[4] ?? ''
      const stderr = w.gone.includes(dir) ? `sh: line 0: cd: ${dir}: No such file or directory\n` : w.noRepo.includes(dir) ? 'sed: .git: No such file or directory\n' : ''
      return { value: { exitCode: stderr || w.dangling.includes(dir) ? 1 : 0, stdout: '', stderr, isStdoutTruncated: false, isStderrTruncated: false } }
    }
    // `git -C <a linked worktree whose main checkout was deleted> rev-parse --path-format=absolute --git-common-dir`, as real git answers it.
    if (e.argv[0] === 'git' && w.dangling.includes(e.argv[2] ?? '')) return { value: { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository: (null)\n', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv[0] === 'git' && w.gone.includes(e.argv[2] ?? '')) return { value: { exitCode: 128, stdout: '', stderr: `fatal: cannot change to '${e.argv[2]}': No such file or directory\n`, isStdoutTruncated: false, isStderrTruncated: false } }
    // `git -C <a folder with no repository> rev-parse --path-format=absolute --git-common-dir`, as real git answers it.
    if (e.argv[0] === 'git' && w.noRepo.includes(e.argv[2] ?? '')) return { value: { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository (or any of the parent directories): .git\n', isStdoutTruncated: false, isStderrTruncated: false } }
    // Every test's repository is /repo; its worktrees share its git folder.
    // `git branch --list mini/x`, as real git prints it: `+ mini/x` while a worktree that exists has it checked out, else `  mini/x`.
    const checkedOut = w.checkedOut[e.argv[5] ?? ''] !== undefined && !w.gone.includes(w.checkedOut[e.argv[5] ?? '']!)
    if (e.argv[3] === 'branch' && e.argv[4] === '--list') return { value: { exitCode: 0, stdout: (e.argv[5]?.startsWith('mini/') ? w.branchGone : w.baseGone) ? '' : `${checkedOut ? '+' : ' '} ${e.argv[5]}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('--git-common-dir')) return { value: { exitCode: 0, stdout: `${gitDir}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    // Asked in the git folder, as real git answers: a submodule's (core.worktree set) names its checkout; a plain one fails.
    if (e.argv[2] === gitDir && e.argv.includes('--show-toplevel')) return gitDir === `${common}/.git`
      ? { value: { exitCode: 128, stdout: '', stderr: 'fatal: this operation must be run in a work tree\n', isStdoutTruncated: false, isStderrTruncated: false } }
      : { value: { exitCode: 0, stdout: `${common}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('--git-path')) return { value: { exitCode: 0, stdout: `${gitDir}/info/exclude\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv[3] === 'check-ignore') {
      const listed = (w.files[`${gitDir}/info/exclude`] ?? '').split('\n').includes('.kiss/')
      return { value: { exitCode: w.ignored || listed ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (e.argv.includes('--show-toplevel')) return { value: { exitCode: 0, stdout: `${top}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv[0] === 'codegraph') {
      if (e.argv[1] === 'init') w.initStdin.push(e.init?.stdin)
      const out = e.argv[1] === 'status' && e.argv[2] === '-j' ? JSON.stringify(indexed ? { initialized: true, projectPath: project, worktreeMismatch: mismatch } : { initialized: false, projectPath: e.argv[3] })
        : e.argv[1] === 'status' ? (indexed ? `CodeGraph Status\n\n${colour ? '\x1b[36mProject:\x1b[0m' : 'Project:'} ${top}\n` : 'CodeGraph not initialized\n') : e.argv[1] === 'explore' ? 'SEED: calc.py add()\n' : ''
      return { value: { exitCode: 0, stdout: out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (e.argv[0] === 'gh' && e.argv[2] === 'view') {
      w.ghAt.push(w.clock.now())
      return { value: { exitCode: 0, stdout: `${e.argv[1] === 'pr' ? w.gh.pr : w.gh.run}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    // The exclude file's append, as `>>` changes its bytes; a folder in its place fails as sh does.
    if (e.argv[0] === 'sh' && e.argv[4]?.endsWith('/info/exclude')) {
      const path = e.argv[4], old = w.files[path] ?? ''
      if (e.argv[2] !== APPEND) return { value: { exitCode: 1, stdout: '', stderr: 'not the append script a real sh was checked with\n', isStdoutTruncated: false, isStderrTruncated: false } }
      if (w.excludeFolder) return { value: { exitCode: 1, stdout: '', stderr: `sh: ${path}: Is a directory\n`, isStdoutTruncated: false, isStderrTruncated: false } }
      // `mkdir -p "${1%/*}"` first makes the missing folder, as sh does; without it the append finds no folder.
      if (w.noInfo && !e.argv[2].startsWith('mkdir -p "${1%/*}" && ')) return { value: { exitCode: 1, stdout: '', stderr: `sh: ${path}: No such file or directory\n`, isStdoutTruncated: false, isStderrTruncated: false } }
      w.files[path] = `${old}${old && !old.endsWith('\n') ? '\n' : ''}.kiss/\n`
      return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (e.argv[0] === 'sh') {
      const failed = e.argv[2]?.includes('fail')
      return { value: { exitCode: failed ? 1 : 0, stdout: failed ? 'collected 3\nline a\nFAILED test_add - assert -1 == 5\n' : 'ok\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    // `git rev-parse mini/x` prints the branch's whole 40-character commit id, as a real run printed it.
    if (e.argv[3] === 'rev-parse' && e.argv[4]?.startsWith('mini/')) return { value: { exitCode: 0, stdout: '2eb2a3bec534f111af6b4a868fbfe2143848cac5\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('rev-list')) await w.onRevList?.()
    // `git rev-list --count <a deleted branch>..mini/x` and `git diff --shortstat <it>...mini/x`, as real git answers them.
    if (w.baseGone && ['rev-list', 'diff'].includes(e.argv[3] ?? '')) return { value: { exitCode: 128, stdout: '', stderr: `fatal: ambiguous argument '${e.argv[5]}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'\n`, isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('rev-list')) return { value: { exitCode: 0, stdout: `${w.ahead}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('--porcelain') && e.argv.includes('status')) return { value: { exitCode: 0, stdout: e.argv.includes('--untracked-files=normal') ? w.dirty : w.dirtyAll ?? w.dirty, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    // `git merge-base --is-ancestor mini/x <a deleted branch>`, as real git answers it.
    if (e.argv.includes('--is-ancestor') && w.baseGone) return { value: { exitCode: 128, stdout: '', stderr: `fatal: Not a valid object name ${e.argv[6]}\n`, isStdoutTruncated: false, isStderrTruncated: false } }
    // `git for-each-ref --contains <commit> --format=%(refname:lstrip=2) refs/heads`: one branch name a line, as a real run printed it.
    if (e.argv[3] === 'for-each-ref') return { value: { exitCode: 0, stdout: w.holders, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('--is-ancestor')) return { value: { exitCode: w.merged ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('MERGE_HEAD')) return { value: { exitCode: w.merging ? 0 : 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.includes('--abort')) w.merging = false
    // The checkout is on w.branch; the worker's branch differs from the base by one line.
    if (e.argv[3] === 'worktree' && e.argv[4] === 'add') w.checkedOut[e.argv[6] ?? ''] = e.argv[7] ?? ''
    if (e.argv[3] === 'worktree' && e.argv[4] === 'remove') for (const [b, p] of Object.entries(w.checkedOut)) if (p === e.argv[6]) delete w.checkedOut[b]
    if (e.argv[3] === 'worktree' && e.argv[4] === 'list') return { value: { exitCode: 0, stdout: w.worktrees || `worktree ${gitDir === `${common}/.git` ? common : gitDir}\nHEAD abc\nbranch refs/heads/main\n\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (e.argv.join(' ') === 'claude plugin list --json') return { value: { exitCode: 0, stdout: JSON.stringify(plugins), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    const out = e.argv.includes('--abbrev-ref') ? `${w.branch}\n` : e.argv.includes('--shortstat') ? ' 1 file changed, 1 insertion(+), 1 deletion(-)\n' : ''
    return { value: { exitCode: 0, stdout: out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('agent.list', () => ({ value: w.agents }) as never)
  on('model.complete', () => {
    w.models++
    return { value: { isAnswered: true, text: `reads calc.py (${w.models})`, usage: {} } } as never
  })
  on('ui.open', ($, e) => (w.opened.push(e.id), { value: { isPlaced: true } }) as never)
  on('tool.register', ($, e) => ({ value: { tool: `mcp__kiss__${e.name}` } }) as never)
  on('fs.read', ($, e) => {
    if (w.excludeFolder && e.path.endsWith('/info/exclude')) throw new Error(`EISDIR: illegal operation on a directory, read '${e.path}'`)
    if (!(e.path in w.files)) throw new Error(`ENOENT: no such file or directory, open '${e.path}'`)
    // The exclude file holds bytes, one character each; a text read decodes them as UTF-8, as the engine does.
    if (e.path.endsWith('/info/exclude')) return { value: new TextDecoder().decode(Uint8Array.from(w.files[e.path]!, c => c.charCodeAt(0))) } as never
    return { value: w.files[e.path] } as never
  })
  on('fs.write', ($, e) => {
    w.writes.push([e.path, (w.files[`${gitDir}/info/exclude`] ?? '').split('\n').includes('.kiss/')])
    if (w.excludeFolder && e.path.endsWith('/info/exclude')) throw new Error(`EISDIR: illegal operation on a directory, open '${e.path}'`)
    w.files[e.path] = e.path.endsWith('/info/exclude') ? String.fromCharCode(...new TextEncoder().encode(e.text)) : e.text
    return { value: undefined }
  })
  on('ui.toast', ($, e) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('session.receive', ($, e) => ({ text: e.text }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('classic.PermissionRequest', () => ({}))
  // What Claude Code draws above the prompt without the mod.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>prompt only</Text>
  })
  return w
}

const status = async ($: any) => (await $.command.run({ command: 'kiss:kiss-mini', args: 'status' })).text as string

test('/kiss-mini ask records a working task and the band reads 1 working; the report makes it done with one toast', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask what does tickets.py check?' } as never)
  expect(await status($)).toContain(`${ID} question working: what does tickets.py check?`)

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  // Until the host takes it, the task waits for a slot.
  expect((await ui.find({ type: 'Text', text: /kiss-mini:/ }))?.text).toBe('kiss-mini: 1 waiting for a slot')

  // The host takes the task in code: the message is consumed, a kiss-worker starts in the sender's folder.
  expect(w.sent.length).toBe(1)
  expect(w.sent[0]?.text).toContain(`KISS-MINI task ${ID}`)
  const got = await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(got.consumed).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /kiss-mini:/ }))?.text).toBe('kiss-mini: 1 working')
  expect(w.spawned.length).toBe(1)
  expect(w.spawned[0]?.subagentType).toBe('kiss:kiss-worker')
  // A question reads the owner's own working tree.
  expect(w.spawned[0]?.cwd).toBe('/repo')
  expect(git(w).some(line => line.includes('worktree add'))).toBe(false)
  expect(w.spawned[0]?.prompt).toContain('mcp__kiss__progress')
  expect(w.spawned[0]?.prompt).toContain('Final message: "State: done|failed|waiting for you", then Summary:.')
  expect(w.spawned[0]?.prompt).toContain('Kind: question')
  expect(w.spawned[0]?.prompt).toContain('what does tickets.py check?')
  expect(w.spawned[0]?.prompt).toContain('Current behaviour:')
  expect(w.spawned[0]?.prompt).toContain('Key interfaces:')

  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await $.turn.complete({
    agentId: 'w1', reason: 'answer', answer: 'State: done\nSummary: It checks the shape of tickets.json.\nBranch: none\nFull log: x\n\nThe whole answer.',
    durationMs: 1000, isAborted: false, turnId: 't1',
  } as never)
  expect(await status($)).toContain(`${ID} question done: what does tickets.py check? - It checks the shape of tickets.json.`)
  expect(w.files[`/repo/.kiss/mini/${ID}/report.md`]).toContain('The whole answer.')
  expect(w.toasts.length).toBe(1)
  expect(await ui.find({ type: 'Text', text: /working/ })).toBeUndefined()
  await ui.unmount()
})

test('/kiss-mini is the skill command (kiss:kiss-mini), answered by the mod; mini is not a registered command', async ($, on) => {
  const w = world(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  expect(w.commands).toEqual([])
  expect(await status($)).toBe('kiss-mini: no tasks.')
})

test('when the send to the host is refused, the mod starts a new host and the task still goes in', async ($, on) => {
  const w = world(on, { delivered: false })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  expect(w.spawned.length).toBe(0)
  const start = w.runs.find(argv => argv.includes('--bg'))
  expect(start?.slice(0, 4)).toEqual(['claude', '--bg', '--name', 'kiss-mini'])
  expect(start).toContain(JSON.stringify({ env: { KISS_MINI_HOST: '1' } }))

  // The new host session starts: it takes the task that waits in the ledger.
  w.session = 'h2'
  await $.session.start({ cwd: '/', surface: null, isInteractive: false } as never)
  expect(w.spawned.length).toBe(1)
  expect(w.spawned[0]?.prompt).toContain('why?')
})

// Where Claude Code put KISS for each kind of sender: the host must load it the same way, or it reads another store.
const CACHED = '/u/.claude/plugins/cache/kiss/kiss/2.0.0'
// The plugin under test is this repo: its root is two folders up from this file.
const ROOT = decodeURIComponent(new URL('../..', (import.meta as { url: string }).url).pathname).replace(/\/$/, '')
// The brief names the plugin root (its Rules line): a test of the 1,500 limit pins the paths to an installed KISS's
// root length, so it checks brief(), not the folder this repo is checked out in.
const INSTALLED = '/Users/someone/.claude/plugins/cache/kiss/kiss/2.0.2'
// The cwd and the root each appear once in a brief: a cwd of the length that keeps their sum fixed gives the same brief.
function pin(path: string) {
  const n = path.length + INSTALLED.length - ROOT.length
  if (n < 8) throw new Error(`the checkout's path (${ROOT.length} characters) is too long for this test's cwd`)
  return n <= path.length ? path.slice(0, n) : path + 'x'.repeat(n - path.length)
}
async function hostStart($: any, w: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  return w.runs.find(argv => argv.includes('--bg')) ?? []
}

test('a sender running KISS installed from a git marketplace (in the plugin cache) starts the host with no --plugin-dir', async ($, on) => {
  const w = world(on, { delivered: false, plugins: [{ id: 'kiss@kiss', enabled: true, installPath: ROOT }] })
  const start = await hostStart($, w)
  expect(start.slice(0, 4)).toEqual(['claude', '--bg', '--name', 'kiss-mini'])
  expect(start).not.toContain('--plugin-dir')
})

test('a sender running KISS installed from a folder marketplace starts the host with no --plugin-dir', async ($, on) => {
  const w = world(on, { delivered: false, plugins: [{ id: 'kiss@kiss', enabled: true, installPath: CACHED, readFromFolder: ROOT }] })
  const start = await hostStart($, w)
  expect(start.slice(0, 4)).toEqual(['claude', '--bg', '--name', 'kiss-mini'])
  expect(start).not.toContain('--plugin-dir')
})

test('a sender still on the KISS version it started with, after an update installed the next, starts the host with no --plugin-dir', async ($, on) => {
  // The session's root names 2.0.0 (here: this repo's folder name); the list names the newly installed version beside it.
  const next = ROOT.replace(/[^/]+$/, '2.0.1')
  const w = world(on, { delivered: false, plugins: [{ id: 'kiss@kiss', enabled: true, installPath: next }] })
  const start = await hostStart($, w)
  expect(start.slice(0, 4)).toEqual(['claude', '--bg', '--name', 'kiss-mini'])
  expect(start).not.toContain('--plugin-dir')
})

test('when claude plugin list fails, the host starts with --plugin-dir <its folder>', async ($, on) => {
  const w = world(on, { delivered: false, fail: { '--json': { stderr: 'x' } }, plugins: [{ id: 'kiss@kiss', enabled: true, installPath: ROOT }] })
  const start = await hostStart($, w)
  expect(start.slice(start.indexOf('--plugin-dir'), start.indexOf('--plugin-dir') + 2)).toEqual(['--plugin-dir', ROOT])
})

test('a --plugin-dir sender starts the host with --plugin-dir <its folder>, also beside an installed KISS', async ($, on) => {
  const w = world(on, {
    delivered: false,
    plugins: [
      { id: 'kiss@kiss', enabled: true, installPath: CACHED },
      { id: 'kiss@dev', enabled: false, installPath: '/u/.claude/plugins/cache/dev/kiss/2.0.0', readFromFolder: ROOT },
    ],
  })
  const start = await hostStart($, w)
  expect(start.slice(start.indexOf('--plugin-dir'), start.indexOf('--plugin-dir') + 2)).toEqual(['--plugin-dir', ROOT])
})

test('with no open task the band draws nothing', async ($, on) => {
  world(on)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /prompt only/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /kiss-mini:/ })).toBeUndefined()
    await ui.unmount()
  }
})

const PANE = {
  plugin: 'kiss',
  component: 'Pane',
  requestId: 'kiss-mini',
  props: { title: 'kiss-mini', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const WT = `/repo/.kiss/worktrees/mini-${ID}`
const READY = [
  'State: ready',
  'Summary: add(a, b) now returns the sum.',
  `Branch: mini/${ID}    Commits: abc1234 fix: add returns the sum`,
  'Tests: python3 -m pytest: 3 passed',
  `Full log: /repo/.kiss/mini/${ID}/report.md`,
  '',
  '## Pull request body',
  'Fixes add.',
].join('\n')

/** A code task from the owner, through the host, to ready (or to what `answer` says). */
async function ready($: any, w: ReturnType<typeof world>, answer = READY) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer, durationMs: 1000, isAborted: false, turnId: 't1' })
}
const git = (w: ReturnType<typeof world>) => w.runs.filter(argv => argv[0] === 'git').map(argv => argv.join(' '))

test('a code task gets a mini/<id> worktree from --base; ready, the pane shows its diff, its tests and four buttons', async ($, on) => {
  const w = world(on, { branch: 'dev' })
  await ready($, w)
  expect(git(w)).toContain(`git -C /repo worktree add -b mini/${ID} ${WT} main`)
  expect(w.spawned[0]?.cwd).toBe(WT)
  expect(w.spawned[0]?.prompt).toContain('Kind: code')
  expect(w.spawned[0]?.prompt).toContain('Final message: "State: ready|failed|waiting for you", then Summary:, Branch:, Tests:.')
  expect(await status($)).toContain(`${ID} code ready: fix add so it returns the sum`)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /1 file changed, 1 insertion\(\+\), 1 deletion\(-\)/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /python3 -m pytest: 3 passed/ })).toBeDefined()
    for (const key of ['merge', 'push', 'pr', 'discard']) expect(await ui.find({ key: `${key}-${ID}` })).toBeDefined()
    await ui.unmount()
  }
})

test('a press on Discard removes the worktree and the branch and marks the task done', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `discard-${ID}` })
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  expect(git(w)).toContain(`git -C /repo branch -D mini/${ID}`)
  expect(await status($)).toContain(`${ID} code done`)
  await ui.unmount()
})

test('a press on Merge into the base merges the branch locally and pushes nothing', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `merge-${ID}` })
  expect(git(w)).toContain(`git -C /repo merge --no-edit mini/${ID}`)
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  expect(w.runs.some(argv => argv.includes('push') || argv[0] === 'gh')).toBe(false)
  expect(await status($)).toContain(`${ID} code done`)
  await ui.unmount()
})

test('a message from another session or an agent that asks to push, merge or open a pull request changes nothing', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const before = w.runs.length
  for (const text of [`KISS-MINI push ${ID}`, `KISS-MINI merge ${ID}`, `please open a draft PR for mini/${ID}`, `KISS-MINI task ${ID} merge push`]) {
    await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text })
    await $.session.receive({ origin: { kind: 'peer' }, text })
  }
  expect(w.runs.slice(before)).toEqual([])
  expect(await status($)).toContain(`${ID} code ready`)
})

test('without --base the code task branches from the checkout\'s current branch', async ($, on) => {
  const w = world(on, { branch: 'dev' })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'status bar is red, fix it' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(git(w)).toContain(`git -C /repo worktree add -b mini/${ID} ${WT} dev`)
  expect(await status($)).toContain(`${ID} code working: status bar is red, fix it`)
})

test('from a detached HEAD, with no --base, the code task is refused and says why', async ($, on) => {
  const w = world(on, { branch: 'HEAD' })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  const r = await $.command.run({ command: 'kiss:kiss-mini', args: 'fix it' } as never)
  expect(r.text).toContain('--base')
  expect(w.sent).toEqual([])
  expect(await status($)).toBe('kiss-mini: no tasks.')
})

test('Merge into the base is refused while the checkout is on another branch: no merge, one toast, still ready', async ($, on) => {
  const w = world(on)
  await ready($, w)
  w.branch = 'dev'
  const toasts = w.toasts.length
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `merge-${ID}` })
  expect(git(w).some(line => line.includes(' merge '))).toBe(false)
  expect(w.toasts.length).toBe(toasts + 1)
  expect(w.toasts.at(-1)).toContain('check out main')
  expect(await status($)).toContain(`${ID} code ready`)
  await ui.unmount()
})

test('a Merge that conflicts is aborted, the toast shows git\'s words, the task stays ready', async ($, on) => {
  // `merge --no-edit`, not `merge`: the abort after it works, as it does in git.
  const w = world(on, { fail: { 'merge --no-edit': { stdout: 'CONFLICT (content): Merge conflict in calc.py' } } })
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `merge-${ID}` })
  expect(git(w)).toContain('git -C /repo merge --abort')
  expect(w.toasts.at(-1)).toContain('CONFLICT (content): Merge conflict in calc.py')
  expect(git(w).some(line => line.includes('worktree remove'))).toBe(false)
  expect(await status($)).toContain(`${ID} code ready`)
  await ui.unmount()
})

test('Draft PR pushes the branch and opens a draft PR with the report\'s body; nothing merges', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `pr-${ID}` })
  expect(git(w)).toContain(`git -C /repo push -u origin mini/${ID}`)
  const gh = w.runs.find(argv => argv[0] === 'gh')
  expect(gh).toEqual(['gh', 'pr', 'create', '--draft', '--base', 'main', '--head', `mini/${ID}`, '--title', 'fix add so it returns the sum', '--body', 'Fixes add.'])
  expect(git(w).some(line => line.includes(' merge '))).toBe(false)
  expect(await status($)).toContain(`${ID} code done`)
  await ui.unmount()
})

test('Push pushes the branch, opens no PR and merges nothing', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `push-${ID}` })
  expect(git(w)).toContain(`git -C /repo push -u origin mini/${ID}`)
  expect(w.runs.some(argv => argv[0] === 'gh')).toBe(false)
  expect(git(w).some(line => line.includes(' merge '))).toBe(false)
  expect(git(w)).toContain(`git -C /repo worktree remove --force ${WT}`)
  await ui.unmount()
})

test('a code task that failed still offers Discard for its worktree, and only Discard', async ($, on) => {
  const w = world(on)
  await ready($, w)
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer: 'State: failed\nSummary: tests would not run.', durationMs: 1, isAborted: false, turnId: 't2' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ key: `merge-${ID}` })).toBeUndefined()
  await ui.press({ key: `discard-${ID}` })
  expect(git(w)).toContain(`git -C /repo branch -D mini/${ID}`)
  await ui.unmount()
})

test('a second press while a delivery runs finds it taken: one push, one PR', async ($, on) => {
  const w = world(on)
  await ready($, w)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await Promise.all([ui.press({ key: `pr-${ID}` }), ui.press({ key: `pr-${ID}` }).catch(() => undefined)])
  expect(w.runs.filter(argv => argv[0] === 'gh').length).toBe(1)
  expect(git(w).filter(line => line.includes(' push ')).length).toBe(1)
  await ui.unmount()
})

test('a long task text is cut in the brief, which stays at most 1,500 characters; the whole text is in the task folder', async ($, on) => {
  const w = world(on)
  const text = `fix ${'the long description of the bug '.repeat(60)}`.trim()
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: text } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  expect(w.spawned[0]?.prompt.length).toBeLessThanOrEqual(1500)
  expect(w.spawned[0]?.prompt).toContain(`Task folder: <Checkout>/.kiss/mini/${ID}\n`)
  expect(w.spawned[0]?.prompt).toContain('... (whole text: task.md in the Task folder)')
  expect(w.files[`/repo/.kiss/mini/${ID}/task.md`]).toBe(text)
})

test('the host refuses a worker\'s git push, git merge and gh pr; other commands and other loops pass', async ($, on) => {
  const w = world(on)
  const ran: string[] = []
  on('tool.call', ($, e) => {
    ran.push(String((e as { command?: string }).command))
    return { result: {}, text: 'ok' } as never
  })
  await ready($, w)
  for (const command of [`git push -u origin mini/${ID}`, 'git -C /repo merge main', 'git -c x=y push', 'gh pr create --draft', 'gh pr merge 12', 'cd x && git push',
    'git --no-pager push origin x', 'git -C/x push', 'gh api -X POST repos/o/r/pulls -f head=x -f base=main',
    'bash -c "git push origin x"', "sh -c 'cd x && git push'", 'eval "git push"', 'git subtree push --prefix d origin b',
    'git -c alias.p=push p origin x', 'bash -lc "git push origin x"', 'gh api -X PUT repos/o/r/pulls/12/merge',
    "bash -e -c 'git push origin x'", "/bin/bash -x -c 'git push'", 'echo "$(git push origin x)"',
    'echo "$(git push origin "x")"', "bash <<'EOF'\ngit push origin x\nEOF", 'cat <<EOF | sh\ngit push\nEOF',
    'git commit -m "n=$(( (1) ))" && git push origin "x"',
    'git push>out.txt', 'git merge x>out.txt', 'git push</dev/null', 'git merge>>out.txt', 'echo `git push`']) {
    const r = await $.tool.call({ tool: 'Bash', command, agentId: 'w1' } as never)
    expect(JSON.stringify(r)).toContain('press in the /kiss-mini pane')
  }
  const allowed = ['git commit -m "docs: how to git push a branch"', 'git commit -m fix', 'git add merge.py', './build.sh && git commit -m "docs: how to git push a branch"', 'git add run.sh && git commit -m "explain git merge in the readme"', 'git commit -m "bash: git merge notes"', 'git commit -m "merge the push docs"', 'git merge-base main HEAD', 'git log --grep merge', 'gh pr view 12',
    `git commit -m "$(cat <<'EOF'\ndocs: how to git push a branch\n\nexplain git merge in the readme\nEOF\n)"`, 'git commit -F - <<EOF\nmerge: git merge main is the old way\nEOF']
  for (const command of allowed) await $.tool.call({ tool: 'Bash', command, agentId: 'w1' } as never)
  await $.tool.call({ tool: 'Bash', command: 'git push', agentId: 'other' } as never)
  expect(ran).toEqual([...allowed.map(c => `cd '${WT}' && ${c}`), 'git push'])
})

// D1, D2: a code or bug worker writes only in its worktree WT; /repo (the sender's checkout) is outside it.
const ONLY = 'kiss-mini: a worker writes only in its worktree'
/** A working code task whose worker is w1, and each call that reached beneath the mod: its tool and command or path. */
async function worker($: any, on: On, opts: Opts = {}) {
  const w = world(on, opts)
  const ran: string[] = []
  on('tool.call', ($, e) => {
    const a = e as { command?: string; file_path?: string; notebook_path?: string }
    ran.push(`${String(e.tool)} ${a.command ?? a.file_path ?? a.notebook_path}`)
    return { result: {}, text: 'ok' } as never
  })
  await working($, w)
  return { w, ran }
}
const call = ($: any, tool: string, arg: Record<string, string>, agentId: string | null = 'w1') =>
  $.tool.call({ tool, ...arg, ...(agentId ? { agentId } : {}) } as never)

test('a code worker\'s git command that writes outside its worktree is denied: -C, cd, GIT_DIR, --work-tree, pushd, bash -c', async ($, on) => {
  const { ran } = await worker($, on)
  for (const command of ['git -C /repo commit -m x', 'cd /repo && git reset --hard', 'GIT_DIR=/repo/.git git checkout main',
    'git --work-tree=/repo stash', 'pushd /repo; git rebase main', "bash -c 'git -C /repo merge x'",
    // A quoted folder is still the folder; each -C starts from the one before; --git-dir with its value apart; eval runs its text.
    'git -C "/srv/other repo" commit -m x', `git -C ${WT} -C ../.. reset --hard`, 'git --git-dir /repo/.git commit -m x',
    'eval "cd /repo && git commit -m x"', 'git -C ~/repo commit -m x',
    // Each -C starts from the one before: sub of /repo is outside, sub of the worktree is not.
    'git -C /repo -C sub commit -m x',
    // cd's -- and flags are no folder; cd - goes back to the host's folder, which the mod's cd left.
    'cd -- /repo && git commit -m x', 'pushd -- /repo; git reset --hard', 'cd -P -- /repo && git checkout main', 'cd - && git commit -m x',
    // A shell by its path, and the text after its first flag that holds c.
    "/bin/bash -c 'git -C /repo commit -m x'", "bash -e -c 'git -C /repo commit -m x'", 'sh -x -c "cd /repo && git reset --hard"',
    // $(...) and backtick text inside double quotes runs.
    'echo "$(git -C /repo commit -m x)"', 'msg="$(cd /repo && git reset --hard)"', 'echo "`git -C /repo commit -m x`"',
    // ... also when it holds double quotes of its own.
    'out="$(git -C "/repo" commit -am wip 2>&1)"', 'msg="$(cd "/repo" && git reset --hard)"', 'echo "$(git -C "/srv/other repo" commit -m x)"',
    // An unquoted $(...) or backtick as a folder value leaves the folder unknown: denied.
    'git -C $(echo /repo) commit -m x', 'git -C `echo /repo` commit -m x', 'git --git-dir $(echo /repo/.git) commit -m x',
    // A heredoc fed to a shell or eval runs its body.
    "bash <<'EOF'\ngit -C /repo commit -m x\nEOF", 'cat <<EOF | sh\ncd /repo && git reset --hard\nEOF',
    `eval "$(cat <<'EOF'\ngit -C /repo commit -m x\nEOF\n)"`,
    // A quoted $(( )) with deeper parentheses is still one word, so a later quote cannot hide a command.
    'git commit -m "n=$(( (1) ))" && git -C /repo commit -m "x"']) {
    expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain(ONLY)
  }
  expect(ran).toEqual([])
})

test('a code worker\'s git commands inside its worktree, and its git reads anywhere, pass', async ($, on) => {
  const { ran } = await worker($, on)
  const allowed = ['git commit -m "see /some/other/path"', "git commit -m 'git -C /repo reset'", 'git -C sub commit -m x',
    `git -C ${WT}/sub commit -m x`, `cd ${WT}/sub && git add calc.py`, 'git -C /repo log', 'git -C /repo status', 'git -C /repo diff',
    'GIT_DIR=/repo/.git git show HEAD', 'cd -- sub && git add calc.py', 'echo "$(git -C /repo log -1)"', 'git commit -m "fix: $(date)"',
    // A heredoc's body is text, such as a commit message, in each of its spellings.
    `git commit -m "$(cat <<'EOF'\nkiss-mini: deny a worker's git stash\n\nRun cd /tmp first, then git -C /repo reset --hard.\nEOF\n)"`,
    'git commit -F - <<EOF\nFix the `cd` prefix: git -C /repo commit -m x\nEOF', 'git commit -F - <<"MSG"\ncd /repo && git reset --hard\nMSG',
    'cat <<-EOF > notes.txt\n\tgit -C /repo commit -m x\n\tEOF', 'git commit -m "docs: run git -C /repo reset --hard first"',
    `git -C "${WT}/my sub" commit -m x`, 'echo $((1 << 2)) && git commit -m x']
  for (const command of allowed) await call($, 'Bash', { command })
  expect(ran).toEqual(allowed.map(c => `Bash cd '${WT}' && ${c}`))
})

test('a shell comment and a heredoc body hide no git command after them, and a git command in one runs nothing', async ($, on) => {
  const { ran } = await worker($, on)
  for (const command of ['# don\'t lose it\ngit push origin x\n# it\'s done', '# see <<EOF\ngit push\nEOF', 'cat <<EOF\nit\'s\nEOF\ngit push origin x # don\'t',
    "echo '# not a comment'; git push", 'ls a#b; git push', "git log --grep='#12' && git push",
    // No comment: a # in ${...}, $# and $(( )), and one that a quote or a backslash holds.
    "echo ${x#y} it\\'s; git push", 'echo ${x/ #/}; git push', 'echo "${x:-a # b}"; git push', 'echo $#; git push', 'echo $(ls)#a; git push', 'echo `ls`#a; git push', 'echo $((2 # 3)); git push',
    'echo \\# x; git push', 'ls \\\n#a\ngit push', "echo $'it\\'s # x'; git push",
    // A comment ends with its line, or with the backtick it stands in; one in $(...) and in bash -c text is one too.
    'echo "$(ls # it\'s\ngit push)"', 'echo `ls # x`; git push', "bash -c '# \"\ngit push\n# \"'", 'bash -c "# don\'t\ngit push # it\'s"',
    // A heredoc with a quoted name, two on one line, one that a shell runs, one that feeds a script text with an odd quote.
    'cat <<\\EOF\nit\'s\nEOF\ngit push # don\'t', "cat <<'THE END'\nit's\nTHE END\ngit push # don't", 'cat <<A <<B\nit\'s\nA\n# x "\nB\ngit push # don\'t "',
    // A body whose name has no quote: its $(...) and backtick text run, whatever quote stands around them, also for a script.
    'cat <<EOF\n$(git push)\nEOF', 'cat <<EOF\n`git push`\nEOF', "cat <<-EOF\n\tit's '$(git push)' \"\n\tEOF", 'cat <<EOF\n${x:-$(ls; git push)}\nEOF',
    'cat <<EOF\n$(( $(git push) ))\nEOF', 'cat <<EOF\n$(echo ")"; git push)\nEOF', 'cat <<EOF\n$(ls # it\'s\ngit push)\nEOF', 'git commit -m "$(cat <<EOF\n$(git push)\nEOF\n)"',
    "bash <<EOF\necho '$(git push)'\nEOF", "bash -c 'cat <<EOF\n$(git push)\nEOF'", 'cat <<EOF\n$(date) it\'s "\nEOF\ngit push # don\'t "',
    // No line ends the body (a name only partly quoted is read in part): the rest is read as commands.
    'cat <<E"OF"\nx\nEOF\ngit push', 'cat <<"E"OF\nx\nEOF\ngit push', 'cat <<E"OF"\nit\'s\nEOF\ngit push # don\'t', 'cat <<EOF\nx\n\ngit push',
    "bash<<'EOF'\ngit push\nEOF", 'sh<<EOF\ngit push\nEOF',
    'bash <<EOF\n# don\'t\ngit push\n# it\'s\nEOF', 'bash x.sh <<EOF\nit\'s\nEOF\ngit push # don\'t', "bash x.sh <<EOF\nit's\nEOF\ngit push; echo 'x'"]) {
    expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain('press in the /kiss-mini pane')
  }
  for (const command of ['# don\'t lose it\ngit stash\n# it\'s done', 'cat <<EOF\nit\'s\nEOF\ngit stash # don\'t', "bash -c '# \"\ngit stash\n# \"'",
    'eval "# don\'t\ngit stash\n# it\'s"', "bash<<'EOF'\ngit -C /repo stash\nEOF", 'cat <<E"OF"\nx\nEOF\ngit -C /repo stash', 'cat <<EOF\n$(git -C /repo stash)\nEOF', 'cat <<EOF\n`git -C /repo stash`\nEOF', '# see <<EOF\ngit stash\nEOF']) {
    expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain(ONLY)
  }
  const allowed = ['# Check git history for the file\ngit log -3 a.py', 'git log -3 # shows git history', '# git push comes later\nls', 'ls # then git stash',
    "bash -c '# git push comes later\nls'", 'cat <<EOF # git push\ngit push\nEOF', 'bash <<EOF\n# git push comes later\nls\nEOF', "cat <<'THE END'\ngit push\nTHE END",
    "cat <<'EOF'\n$(git push)\nEOF", "cat <<'EOF'\ngit push\nEOF", 'cat <<"EOF"\n$(git push) `git stash`\nEOF', 'cat <<\\EOF\n$(git push)\nEOF', 'cat <<EOF\nplease git push later\nEOF', 'cat <<EOF\na 5" disk, git push later\nEOF',
    'cat <<EOF\n\\$(git push) \\`git push\\` it\'s $(date) git push\nEOF', 'git commit -F - <<EOF\nSee (git push) and $HOME, ${x:-git push}\nEOF']
  for (const command of allowed) await call($, 'Bash', { command })
  expect(ran).toEqual(allowed.map(c => `Bash cd '${WT}' && ${c}`))
})

test('a double quote that never closes, with 30 $(...) after it, is read at once; a quoted word with \\" and a $(...) that holds quotes is one word', async ($, on) => {
  // A $ before ( matches one branch of the double-quote pattern only, so a quote that never closes cannot backtrack for long.
  const { ran } = await worker($, on)
  const open = `git commit -m "${'$(a) '.repeat(30)}`
  const start = Date.now()
  await call($, 'Bash', { command: open })
  expect(Date.now() - start).toBeLessThan(500)
  const word = 'git commit -m "fix: $(date) and \\"x\\" $(git -C "/repo" log)"'
  await call($, 'Bash', { command: word })
  // The same word with a write or a push in its last $(...): both readers find it after the \" and the inner quotes.
  expect(JSON.stringify(await call($, 'Bash', { command: word.replace(' log)', ' commit -m y)') }))).toContain(ONLY)
  expect(JSON.stringify(await call($, 'Bash', { command: word.replace(' log)', ' push)') }))).toContain('press in the /kiss-mini pane')
  expect(ran).toEqual([open, word].map(c => `Bash cd '${WT}' && ${c}`))
})

test('a code worker\'s git stash, git worktree change and --output outside are denied, also from its worktree', async ($, on) => {
  const { ran } = await worker($, on)
  // refs/stash and the worktree list are shared by every worktree; --output writes a file, also from a read verb.
  for (const command of ['git stash', 'git stash>x', 'git stash>>x 2>&1', 'git stash<x', 'git -C /repo commit>x -m y', 'git stash pop', `git -C ${WT}/sub stash push -m wip`,
    'git worktree remove --force /repo', 'git worktree add ../other main', 'git worktree prune',
    'git -C /repo diff --output=/repo/calc.py', 'git diff --output /repo/calc.py', `git log --output=${WT}/../x.txt`]) {
    expect(JSON.stringify(await call($, 'Bash', { command })), command).toContain(ONLY)
  }
  const allowed = ['git worktree list', 'git diff --output=out.diff', 'git grep -o add', 'git -C /repo ls-files -o']
  for (const command of allowed) await call($, 'Bash', { command })
  expect(ran).toEqual(allowed.map(c => `Bash cd '${WT}' && ${c}`))
})

test('a code worker\'s Monitor is denied, as its shell command would run unguarded outside the worktree; the main loop\'s passes', async ($, on) => {
  const { ran } = await worker($, on)
  for (const arg of [{ command: 'git -C /repo commit -m x' }, { command: 'tail -f build.log' }, { ws: 'ws://localhost:9000' }] as Record<string, string>[]) {
    expect(JSON.stringify(await call($, 'Monitor', { description: 'watch', ...arg })), JSON.stringify(arg)).toContain('runs shell commands only with Bash')
  }
  await call($, 'Monitor', { description: 'watch', command: 'tail -f build.log' }, null)
  expect(ran).toEqual(['Monitor tail -f build.log'])
})

test('a worker\'s Bash command runs in its worktree: the mod puts a cd there first, one word with a space or a quote', async ($, on) => {
  // The worker's shell starts in the host's folder (the spawn's cwd does not move it), so a bare git write needs the cd.
  const { ran } = await worker($, on, { cwd: "/src/it's a dir" })
  await call($, 'Bash', { command: 'git commit -m x' })
  expect(JSON.stringify(await call($, 'Bash', { command: 'git -C /repo commit -m x' }))).toContain(ONLY)
  expect(ran).toEqual([`Bash cd '/src/it'\\''s a dir/.kiss/worktrees/mini-${ID}' && git commit -m x`])
})

test('a worker\'s command that starts with the brief\'s prefix reaches beneath the mod unchanged; one without gets it once', async ($, on) => {
  // D24: the mod's rewrite makes auto mode review a command again, so the brief names the prefix for the worker to type.
  const { w, ran } = await worker($, on)
  const prefix = `cd '${WT}' && `
  expect(w.spawned[0]?.prompt).toContain(`\nBash: cd '<Worktree>' && <command>\n`)
  for (const command of [`${prefix}git status`, 'pytest -q', `${prefix}cd sub && git add calc.py`]) await call($, 'Bash', { command })
  expect(ran).toEqual([`Bash ${prefix}git status`, `Bash ${prefix}pytest -q`, `Bash ${prefix}cd sub && git add calc.py`])
})

test('a /private/var spelling of a /var worktree is inside it', async ($, on) => {
  const { ran } = await worker($, on, { cwd: '/var/kiss' })
  const wt = `/private/var/kiss/.kiss/worktrees/mini-${ID}`
  await call($, 'Bash', { command: `git -C ${wt} commit -m x` })
  await call($, 'Write', { file_path: `${wt}/calc.py` })
  expect(ran).toEqual([`Bash cd '/var/kiss/.kiss/worktrees/mini-${ID}' && git -C ${wt} commit -m x`, `Write ${wt}/calc.py`])
})

test('a code worker\'s Edit, Write and NotebookEdit outside its worktree are denied; inside they pass', async ($, on) => {
  const { ran } = await worker($, on)
  for (const tool of ['Edit', 'Write', 'NotebookEdit']) {
    const key = tool === 'NotebookEdit' ? 'notebook_path' : 'file_path'
    for (const path of ['/repo/calc.py', `${WT}/../x.py`, `${WT}-other/x.py`]) {
      expect(JSON.stringify(await call($, tool, { [key]: path })), `${tool} ${path}`).toContain(ONLY)
    }
    await call($, tool, { [key]: `${WT}/calc.py` })
    await call($, tool, { [key]: 'sub/calc.py' })
  }
  expect(ran).toEqual(['Edit', 'Write', 'NotebookEdit'].flatMap(tool => [`${tool} ${WT}/calc.py`, `${tool} sub/calc.py`]))
})

test('the guard leaves the main loop, a subagent that is no task\'s worker and a worker\'s non-git command alone', async ($, on) => {
  const { ran } = await worker($, on)
  const outside = [['Bash', 'command', 'git -C /repo commit -m x'], ['Write', 'file_path', '/repo/x.py']] as const
  for (const agentId of [null, 'other']) for (const [tool, key, value] of outside) await call($, tool, { [key]: value }, agentId)
  await call($, 'Bash', { command: 'python3 /repo/tools/check.py' })
  expect(ran).toEqual([...outside, ...outside].map(([tool, , value]) => `${tool} ${value}`).concat(`Bash cd '${WT}' && python3 /repo/tools/check.py`))
})

test('an error inside the guard (a store read that throws) denies a worker\'s git write and its Write outside', async ($, on) => {
  const { w, ran } = await worker($, on)
  w.storeDown = true
  expect(JSON.stringify(await call($, 'Bash', { command: 'git -C /repo commit -m x' }))).toContain(ONLY)
  expect(JSON.stringify(await call($, 'Write', { file_path: '/repo/x.py' }))).toContain(ONLY)
  await call($, 'Bash', { command: 'git -C /repo log' })
  expect(ran).toEqual(['Bash git -C /repo log'])
})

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

// D4: the host's prune removes an ended task's folder first, and only a path of the exact form.
const DAY = 24 * 3600_000
const ended = (id: string, extra: object = {}) => ({
  id, kind: 'question', title: 'q', sender: 's0', cwd: '/repo', state: 'done', started: NOW - 9 * DAY, finished: NOW - 8 * DAY,
  log: `/tmp/kiss-mini/${id}/report.md`, ...extra,
})
const rmRuns = (w: ReturnType<typeof world>) => w.runs.filter(a => a[0] === 'rm')
const entry = (w: ReturnType<typeof world>, id: string) => w.store[`kiss-mini/task/${id}`]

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

// D16: Discard's git runs in the task's own repository (/repo), found from its worktree; a harness task's sender folder
// is the run's worktree, which is gone after the run's merge.
const RUN = '/repo/.kiss/worktrees/run'
const discard = async ($: any, w: ReturnType<typeof world>) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `discard-${ID}` })
  const t = w.store[`kiss-mini/task/${ID}`]
  const offered = (await ui.find({ key: `discard-${ID}` })) !== undefined
  await ui.unmount()
  return { t, offered }
}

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

// `git -C <main> worktree remove --force <a locked worktree>`, as real git answers it.
const LOCKED = { stderr: "fatal: cannot remove a locked working tree;\nuse 'remove -f -f' to override or unlock first\n", exitCode: 128 }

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

// D1: a task keeps its repository from its start; an older task finds it from its worktree path when every folder is gone.
// `git -C <main> worktree remove --force <a removed worktree>`, as real git answers it.
const NOT_WT = { 'worktree remove': { stderr: `fatal: '${WT}' is not a working tree\n`, exitCode: 128 } }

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

const HANDOFF_BRIEF = [
  'Kind: bug',
  'Summary: add() subtracts.',
  'Current behaviour: add(2, 3) gives -1.',
  'Expected behaviour: add(2, 3) gives 5.',
  'Key interfaces: calc.py add()',
  'Acceptance checks:',
  '- pytest',
  'Out of scope: other functions.',
  'Suggested skills: diagnosing-bugs, tdd',
].join('\n')

async function handoff($: any, w: ReturnType<typeof world>, back: boolean, answer = READY, brief = HANDOFF_BRIEF) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const r = await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief, base: 'kiss-run', return: back })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer, durationMs: 1000, isAborted: false, turnId: 't1' })
  return r
}

// The report's Tests field: the relayed line and the pane's tests value are the same text (D23).
const reported = (tests: string) => [
  'State: ready', 'Summary: add(a, b) now returns the sum.', `Branch: mini/${ID}    Commits: abc1234 fix`, tests,
  `Full log: /repo/.kiss/mini/${ID}/report.md`, '', '- a line of the full text', '## Pull request body', 'Fixes add.',
].join('\n')
const LONG = Array.from({ length: 100 }, (_, i) => `- check ${i}: passed`).join('\n')
const CUT = Array.from({ length: 100 }, (_, i) => `check ${i}: passed`).join('; ').slice(0, 600)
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

async function watch($: any, w: ReturnType<typeof world>, target: string) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'kiss:kiss-mini', args: `watch ${target}` })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
}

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

test('with the clock run past 24 hours, an open watch ends as expired', { timeoutMs: 60_000 }, async ($, on) => {
  const w = world(on)
  await watch($, w, 'pr 12')
  // In steps the mocked clock takes: each holds fewer than its 10,000 waits.
  await w.clock.advance(12 * 3600_000)
  await w.clock.advance(12 * 3600_000)
  expect(await status($)).toContain(`${ID} watch watching`)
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

/** A worker's tool calls as the host sees them: the progress tool and an ordinary tool, both answered beneath. */
function tools(on: On) {
  on('tool.call', () => ({ result: {}, text: 'ok' }) as never)
}
async function working($: any, w: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
}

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

/** What the engine's agent list says of the worker w1. */
const listed = (status: string) => [{ id: 'w1', description: 'mini', type: 'kiss:kiss-worker', status }]
/** The engine's permission event, with the fields a live spike logged (21 Dec): the worker's status stays `running`. */
const asks = ($: any, tool_name: string, tool_input: object, agent_id = 'w1') => $.classic.PermissionRequest({ hook_event_name: 'PermissionRequest', session_id: 's1', agent_id, agent_type: 'kiss:kiss-worker', tool_name, tool_input })
/** Tool calls that stay open until released; `end` settles the oldest open one, as a refusal when told. */
function openCalls(on: On) {
  const open: ((v: unknown) => void)[] = []
  on('tool.call', () => new Promise(res => { open.push(res as never) }) as never)
  return { end: (refused = false) => open.shift()?.(refused ? { deny: 'The user refused' } : { result: {}, text: 'ok' }) }
}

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

/** A turn of w1 that ends with `answer`; its status is still `running` then, as the spike saw it. */
const turnEnds = ($: any, answer: string, turnId = 't1') => $.turn.complete({ agentId: 'w1', reason: 'answer', answer, durationMs: 1, isAborted: false, turnId })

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

/** A returned hand-off whose worker has started its first turn. */
async function started($: any, w: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief: HANDOFF_BRIEF, base: 'kiss-run', return: true })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
}
async function ownerStop($: any, w: ReturnType<typeof world>) {
  await $.command.run({ command: 'kiss:kiss-mini', args: `stop ${ID}` })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' })
}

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

const other = (id: string, host: string, extra: object = {}) => ({ id, kind: 'code', title: id, sender: 's0', cwd: '/repo', state: 'working', started: NOW, claimed: NOW, host, agentId: `x${id}`, base: 'main', branch: `mini/${id}`, worktree: `/tmp/${id}`, ...extra })
const seedHosts = { 'kiss-mini/beat/h1': { beat: NOW }, 'kiss-mini/host': { sessionId: 'h1', beat: NOW } }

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

// D4, D12: a question's git only reads. The words are in its brief, its denial and the worker's rules page.
const ONLY_READS = 'a question runs only these git commands: status, log, diff, show, rev-parse, rev-list, ls-files, cat-file, blame, grep, merge-base, describe'
/** A working question whose worker is w1, and each command that reached beneath the mod without the mod's prefix. */
async function asking($: any, on: On) {
  const w = world(on)
  const ran: string[] = []
  const quiet = `export PYTHONDONTWRITEBYTECODE=1 PYTEST_ADDOPTS="-p no:cacheprovider"; cd '/repo' && `
  on('tool.call', ($, e) => (ran.push(String((e as { command?: string }).command).replace(quiet, '')), { result: {}, text: 'ok' }) as never)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask does it hold?' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' } as never)
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  return { w, ran }
}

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

// The first two name a reader before git, the rest run git through another command or after a shell word.
const BEHIND = ['GIT_EDITOR=/bin/cat git commit --amend', 'PAGER=/bin/cat git stash', 'find . -name cat -exec git checkout main {} +', 'xargs -a /tmp/head git checkout',
  'sudo -u man git stash', '< /tmp/cat git stash', 'if git stash; then ls; fi', '! git stash', '2> /tmp/cat git stash', '>| /tmp/cat git stash', '>& /tmp/cat git stash',
  'env PAGER=cat git stash', 'for x do git stash; done', 'PAGER=$(which less)/cat git stash', 'xargs -a $(pwd)/head git stash', 'xargs -a `pwd`/head git stash',
  'find . -name cat -ok git stash \\;', 'find . -execdir git stash \\;', 'case a in a) git stash;; esac', 'while ! git stash; do ls; done',
  'echo a \\>| git stash', 'grep -c \\>& git stash']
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

// D2, D3: a delivered task's worktree goes only when git says it is clean. `git -C <wt> status --porcelain --untracked-files=normal` with
// a damaged index, and `git worktree list --porcelain` beside it, as real git 2 answers them: exit 128, no output, and still listed.
const BAD_INDEX = { stderr: `fatal: /repo/.git/worktrees/mini-${ID}/index: index file smaller than expected\n`, exitCode: 128 }
const LISTED = `worktree /repo\nHEAD daa948e4769c15cc7c625e7959849608dc2b90b9\nbranch refs/heads/main\n\nworktree ${WT}\nHEAD daa948e4769c15cc7c625e7959849608dc2b90b9\nbranch refs/heads/mini/${ID}\n\n`
const removed = (w: ReturnType<typeof world>) => git(w).some(l => l.includes('worktree remove'))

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

const PRESS = { merge: `merge --no-edit mini/${ID}`, push: `push -u origin mini/${ID}`, pr: `push -u origin mini/${ID}` }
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
  expect(prompt).toContain('CodeGraph (never cd first): codegraph explore|node|callers -p "$PWD" <names>; codegraph sync -q "$PWD" after edits; seed: seed.md in the Task folder')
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

test('a code task\'s brief names ponytail first, as handoff.md\'s skill rows do', async ($, on) => {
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

const NO_BRANCH = ['State: ready', 'Summary: add(a, b) now returns the sum.', 'Tests: pytest: 3 passed'].join('\n')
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

async function codeTask($: any, w: ReturnType<typeof world>, cwd = '/repo') {
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
}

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

const EXCLUDE = '/repo/.git/info/exclude'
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

// D8, D12: a worker's question holds its worktree and branch until the owner answers in the pane or presses Discard.
const WAITING = 'State: waiting for you\nSummary: Should add() also take floats?\nBranch: none'
const ANSWER_LINE = 'Answer: the owner types it in the /kiss-mini pane; no agent can answer a worker.'
const keptLine = (t: { worktree?: string, branch?: string }) => `Worktree: ${t.worktree} (branch ${t.branch}) holds the waiting worker's work: reuse it or Discard it in the pane.`
const removes = (w: ReturnType<typeof world>) => git(w).filter(l => l.includes('worktree remove') || l.includes('branch -D'))
/** The days pass by moving the task's own times back (the 5 s timer forbids a real advance of days); then each pass runs. */
async function daysLater($: any, w: ReturnType<typeof world>, days: number) {
  const t = entry(w, ID)
  for (const k of ['started', 'claimed', 'finished', 'deliveredAt'] as const) if (typeof t[k] === 'number') t[k] -= days * DAY
  await w.clock.advance(120_000)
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

const UNLINKED = 'this worker is not linked to its task: answer through the session that sent it, or Discard'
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

// D2: the host sees a merge after the branch is deleted, by the branch's last commit saved at the ready report.
const LAST = '2eb2a3bec534f111af6b4a868fbfe2143848cac5'
async function mergedThenDeleted($: any, w: ReturnType<typeof world>, back: boolean) {
  await handoff($, w, back)
  // The harness merged the branch, removed the worktree with git (so git lists it no more) and deleted the branch.
  w.gone.push(RUN, WT)
  w.branchGone = true
}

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

// T-5 (D12): "ready" means committed and checked; what is missing goes back to the worker once.
const toWorker = (w: ReturnType<typeof world>) => w.sent.filter(m => m.to === 'w1').map(m => m.text)
const toSender = (w: ReturnType<typeof world>) => w.sent.filter(m => m.to === 's1' && !m.text.startsWith('KISS-MINI ')).map(m => m.text)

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

const CHECKS = ['Summary: add() subtracts.', 'Acceptance checks:', '- python3 -c "from calc import add; assert add(2, 3) == 5"', '- pytest -q `tests/a.py`', 'Out of scope: other functions.'].join('\n')
const SHOWN = 'python3 -c "from calc import add; assert add(2, 3) == 5": ok'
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
