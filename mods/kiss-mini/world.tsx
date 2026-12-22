// The helpers the mod's test files share: the fake engine beneath the mod, and the steps tests repeat.
import { mock, test as kit, type TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

// Each test gets 60 s, not the kit's 5: under the load of the one test command a test of 0.1 s took 4 s.
export const test = (name: string, body: TestBody) => kit(name, { timeoutMs: 60_000 }, body)

export const BAND = {
  plugin: 'kiss',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isWorking: false, maxRows: 12, bodyColumns: 100, scroll: { offset: 0, bodyRows: 12 }, view: {} },
} as const

// 2 Nov 2026, 14:30:05 UTC: the task id is 1102-143005.
export const NOW = Date.UTC(2026, 10, 2, 14, 30, 5)

export const ID = '1102-143005'

// The exclude append's script, as a real sh ran it on real files (a Latin-1 byte with no final newline, no info/ folder,
// a folder in the file's place): a test has no process to run it, so the fake takes only this text. A change re-runs that check.
// The check that a folder's git entry resolves (deliverOnce), as the mod sends it to sh.
export const GIT_ENTRY = 'cd "$1" && { test -d .git || test -e "$(sed -n "s/^gitdir: //p" .git)"; }'

export const APPEND = 'mkdir -p "${1%/*}" && { [ -s "$1" ] && [ -n "$(tail -c 1 "$1")" ] && echo >> "$1"; echo .kiss/ >> "$1"; }'

/** The engine beneath the mod: one session that is both the sender and the host. */
export type Opts = {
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

export function world(on: On, { delivered = true, branch = 'main', fail = {}, store, hang = [], tmp = '/tmp/', cwd = '/repo', plugins = [], indexed = false, colour = false, top = cwd, seedMs = 0, common = top, project = top, mismatch = null, gitDir = `${common}/.git` }: Opts = {}) {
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

export const status = async ($: any) => (await $.command.run({ command: 'kiss:kiss-mini', args: 'status' })).text as string

// Where Claude Code put KISS for each kind of sender: the host must load it the same way, or it reads another store.
export const CACHED = '/u/.claude/plugins/cache/kiss/kiss/2.0.0'

// The plugin under test is this repo: its root is two folders up from this file.
export const ROOT = decodeURIComponent(new URL('../..', (import.meta as { url: string }).url).pathname).replace(/\/$/, '')

// The brief names the plugin root (its Rules line): a test of the 1,500 limit pins the paths to an installed KISS's
// root length, so it checks brief(), not the folder this repo is checked out in.
export const INSTALLED = '/Users/someone/.claude/plugins/cache/kiss/kiss/2.0.2'

// The cwd and the root each appear once in a brief: a cwd of the length that keeps their sum fixed gives the same brief.
export function pin(path: string) {
  const n = path.length + INSTALLED.length - ROOT.length
  if (n < 8) throw new Error(`the checkout's path (${ROOT.length} characters) is too long for this test's cwd`)
  return n <= path.length ? path.slice(0, n) : path + 'x'.repeat(n - path.length)
}

export async function hostStart($: any, w: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'ask why?' } as never)
  return w.runs.find(argv => argv.includes('--bg')) ?? []
}

export const PANE = {
  plugin: 'kiss',
  component: 'Pane',
  requestId: 'kiss-mini',
  props: { title: 'kiss-mini', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

export const WT = `/repo/.kiss/worktrees/mini-${ID}`

export const READY = [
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
export async function ready($: any, w: ReturnType<typeof world>, answer = READY) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer, durationMs: 1000, isAborted: false, turnId: 't1' })
}

export const git = (w: ReturnType<typeof world>) => w.runs.filter(argv => argv[0] === 'git').map(argv => argv.join(' '))

// D1, D2: a code or bug worker writes only in its worktree WT; /repo (the sender's checkout) is outside it.
export const ONLY = 'kiss-mini: a worker writes only in its worktree'

/** A working code task whose worker is w1, and each call that reached beneath the mod: its tool and command or path. */
export async function worker($: any, on: On, opts: Opts = {}) {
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

export const call = ($: any, tool: string, arg: Record<string, string>, agentId: string | null = 'w1') =>
  $.tool.call({ tool, ...arg, ...(agentId ? { agentId } : {}) } as never)

// D4: the host's prune removes an ended task's folder first, and only a path of the exact form.
export const DAY = 24 * 3600_000

export const ended = (id: string, extra: object = {}) => ({
  id, kind: 'question', title: 'q', sender: 's0', cwd: '/repo', state: 'done', started: NOW - 9 * DAY, finished: NOW - 8 * DAY,
  log: `/tmp/kiss-mini/${id}/report.md`, ...extra,
})

export const rmRuns = (w: ReturnType<typeof world>) => w.runs.filter(a => a[0] === 'rm')

export const entry = (w: ReturnType<typeof world>, id: string) => w.store[`kiss-mini/task/${id}`]

// D16: Discard's git runs in the task's own repository (/repo), found from its worktree; a harness task's sender folder
// is the run's worktree, which is gone after the run's merge.
export const RUN = '/repo/.kiss/worktrees/run'

export const discard = async ($: any, w: ReturnType<typeof world>) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `discard-${ID}` })
  const t = w.store[`kiss-mini/task/${ID}`]
  const offered = (await ui.find({ key: `discard-${ID}` })) !== undefined
  await ui.unmount()
  return { t, offered }
}

// `git -C <main> worktree remove --force <a locked worktree>`, as real git answers it.
export const LOCKED = { stderr: "fatal: cannot remove a locked working tree;\nuse 'remove -f -f' to override or unlock first\n", exitCode: 128 }

// D1: a task keeps its repository from its start; an older task finds it from its worktree path when every folder is gone.
// `git -C <main> worktree remove --force <a removed worktree>`, as real git answers it.
export const NOT_WT = { 'worktree remove': { stderr: `fatal: '${WT}' is not a working tree\n`, exitCode: 128 } }

export const HANDOFF_BRIEF = [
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

export async function handoff($: any, w: ReturnType<typeof world>, back: boolean, answer = READY, brief = HANDOFF_BRIEF) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  const r = await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief, base: 'kiss-run', return: back })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
  await $.turn.complete({ agentId: 'w1', reason: 'answer', answer, durationMs: 1000, isAborted: false, turnId: 't1' })
  return r
}

// The report's Tests field: the relayed line and the pane's tests value are the same text (D23).
export const reported = (tests: string) => [
  'State: ready', 'Summary: add(a, b) now returns the sum.', `Branch: mini/${ID}    Commits: abc1234 fix`, tests,
  `Full log: /repo/.kiss/mini/${ID}/report.md`, '', '- a line of the full text', '## Pull request body', 'Fixes add.',
].join('\n')

export const LONG = Array.from({ length: 100 }, (_, i) => `- check ${i}: passed`).join('\n')

export const CUT = Array.from({ length: 100 }, (_, i) => `check ${i}: passed`).join('; ').slice(0, 600)

export async function watch($: any, w: ReturnType<typeof world>, target: string) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'kiss:kiss-mini', args: `watch ${target}` })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
}

/** A worker's tool calls as the host sees them: the progress tool and an ordinary tool, both answered beneath. */
export function tools(on: On) {
  on('tool.call', () => ({ result: {}, text: 'ok' }) as never)
}

export async function working($: any, w: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
}

/** What the engine's agent list says of the worker w1. */
export const listed = (status: string) => [{ id: 'w1', description: 'mini', type: 'kiss:kiss-worker', status }]

/** The engine's permission event, with the fields a live spike logged (21 Dec): the worker's status stays `running`. */
export const asks = ($: any, tool_name: string, tool_input: object, agent_id = 'w1') => $.classic.PermissionRequest({ hook_event_name: 'PermissionRequest', session_id: 's1', agent_id, agent_type: 'kiss:kiss-worker', tool_name, tool_input })

/** Tool calls that stay open until released; `end` settles the oldest open one, as a refusal when told. */
export function openCalls(on: On) {
  const open: ((v: unknown) => void)[] = []
  on('tool.call', () => new Promise(res => { open.push(res as never) }) as never)
  return { end: (refused = false) => open.shift()?.(refused ? { deny: 'The user refused' } : { result: {}, text: 'ok' }) }
}

/** A turn of w1 that ends with `answer`; its status is still `running` then, as the spike saw it. */
export const turnEnds = ($: any, answer: string, turnId = 't1') => $.turn.complete({ agentId: 'w1', reason: 'answer', answer, durationMs: 1, isAborted: false, turnId })

/** A returned hand-off whose worker has started its first turn. */
export async function started($: any, w: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'mcp__kiss__handoff', kind: 'bug', title: 'add subtracts', brief: HANDOFF_BRIEF, base: 'kiss-run', return: true })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent[0]?.text ?? '' })
  await $.turn.start({ agentId: 'w1', text: w.spawned[0]?.prompt ?? '', turnId: 't1' })
}

export async function ownerStop($: any, w: ReturnType<typeof world>) {
  await $.command.run({ command: 'kiss:kiss-mini', args: `stop ${ID}` })
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' })
}

export const other = (id: string, host: string, extra: object = {}) => ({ id, kind: 'code', title: id, sender: 's0', cwd: '/repo', state: 'working', started: NOW, claimed: NOW, host, agentId: `x${id}`, base: 'main', branch: `mini/${id}`, worktree: `/tmp/${id}`, ...extra })

export const seedHosts = { 'kiss-mini/beat/h1': { beat: NOW }, 'kiss-mini/host': { sessionId: 'h1', beat: NOW } }

// D4, D12: a question's git only reads. The words are in its brief, its denial and the worker's rules page.
export const ONLY_READS = 'a question runs only these git commands: status, log, diff, show, rev-parse, rev-list, ls-files, cat-file, blame, grep, merge-base, describe'

/** A working question whose worker is w1, and each command that reached beneath the mod without the mod's prefix. */
export async function asking($: any, on: On) {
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

// The first two name a reader before git, the rest run git through another command or after a shell word.
export const BEHIND = ['GIT_EDITOR=/bin/cat git commit --amend', 'PAGER=/bin/cat git stash', 'find . -name cat -exec git checkout main {} +', 'xargs -a /tmp/head git checkout',
  'sudo -u man git stash', '< /tmp/cat git stash', 'if git stash; then ls; fi', '! git stash', '2> /tmp/cat git stash', '>| /tmp/cat git stash', '>& /tmp/cat git stash',
  'env PAGER=cat git stash', 'for x do git stash; done', 'PAGER=$(which less)/cat git stash', 'xargs -a $(pwd)/head git stash', 'xargs -a `pwd`/head git stash',
  'find . -name cat -ok git stash \\;', 'find . -execdir git stash \\;', 'case a in a) git stash;; esac', 'while ! git stash; do ls; done',
  'echo a \\>| git stash', 'grep -c \\>& git stash']

// D2, D3: a delivered task's worktree goes only when git says it is clean. `git -C <wt> status --porcelain --untracked-files=normal` with
// a damaged index, and `git worktree list --porcelain` beside it, as real git 2 answers them: exit 128, no output, and still listed.
export const BAD_INDEX = { stderr: `fatal: /repo/.git/worktrees/mini-${ID}/index: index file smaller than expected\n`, exitCode: 128 }

export const LISTED = `worktree /repo\nHEAD daa948e4769c15cc7c625e7959849608dc2b90b9\nbranch refs/heads/main\n\nworktree ${WT}\nHEAD daa948e4769c15cc7c625e7959849608dc2b90b9\nbranch refs/heads/mini/${ID}\n\n`

export const removed = (w: ReturnType<typeof world>) => git(w).some(l => l.includes('worktree remove'))

export const PRESS = { merge: `merge --no-edit mini/${ID}`, push: `push -u origin mini/${ID}`, pr: `push -u origin mini/${ID}` }

export const NO_BRANCH = ['State: ready', 'Summary: add(a, b) now returns the sum.', 'Tests: pytest: 3 passed'].join('\n')

export async function codeTask($: any, w: ReturnType<typeof world>, cwd = '/repo') {
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true } as never)
  await $.command.run({ command: 'kiss:kiss-mini', args: 'fix add so it returns the sum --base main' } as never)
  await $.session.receive({ origin: { kind: 'peer', plugin: 'kiss' }, text: w.sent.at(-1)?.text ?? '' } as never)
}

export const EXCLUDE = '/repo/.git/info/exclude'

// D8, D12: a worker's question holds its worktree and branch until the owner answers in the pane or presses Discard.
export const WAITING = 'State: waiting for you\nSummary: Should add() also take floats?\nBranch: none'

export const ANSWER_LINE = 'Answer: the owner types it in the /kiss-mini pane; no agent can answer a worker.'

export const keptLine = (t: { worktree?: string, branch?: string }) => `Worktree: ${t.worktree} (branch ${t.branch}) holds the waiting worker's work: reuse it or Discard it in the pane.`

export const removes = (w: ReturnType<typeof world>) => git(w).filter(l => l.includes('worktree remove') || l.includes('branch -D'))

/** The days pass by moving the task's own times back (the 5 s timer forbids a real advance of days); then each pass runs. */
export async function daysLater($: any, w: ReturnType<typeof world>, days: number) {
  const t = entry(w, ID)
  for (const k of ['started', 'claimed', 'finished', 'deliveredAt'] as const) if (typeof t[k] === 'number') t[k] -= days * DAY
  await w.clock.advance(120_000)
}

export const UNLINKED = 'this worker is not linked to its task: answer through the session that sent it, or Discard'

// D2: the host sees a merge after the branch is deleted, by the branch's last commit saved at the ready report.
export const LAST = '2eb2a3bec534f111af6b4a868fbfe2143848cac5'

export async function mergedThenDeleted($: any, w: ReturnType<typeof world>, back: boolean) {
  await handoff($, w, back)
  // The harness merged the branch, removed the worktree with git (so git lists it no more) and deleted the branch.
  w.gone.push(RUN, WT)
  w.branchGone = true
}

// T-5 (D12): "ready" means committed and checked; what is missing goes back to the worker once.
export const toWorker = (w: ReturnType<typeof world>) => w.sent.filter(m => m.to === 'w1').map(m => m.text)

export const toSender = (w: ReturnType<typeof world>) => w.sent.filter(m => m.to === 's1' && !m.text.startsWith('KISS-MINI ')).map(m => m.text)

export const CHECKS = ['Summary: add() subtracts.', 'Acceptance checks:', '- python3 -c "from calc import add; assert add(2, 3) == 5"', '- pytest -q `tests/a.py`', 'Out of scope: other functions.'].join('\n')

export const SHOWN = 'python3 -c "from calc import add; assert add(2, 3) == 5": ok'
