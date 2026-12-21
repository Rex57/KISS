export type Delivery = 'merge' | 'push' | 'pr' | 'discard'

export type State = 'working' | 'waiting for you' | 'ready' | 'watching' | 'done' | 'failed'

/** One ledger entry, kept in `$.store` under `kiss-mini/task/<id>` and shared by every session. */
export type Task = {
  id: string
  kind: 'question' | 'code' | 'bug' | 'watch'
  /** A watch: what it checks, its last status, when it checks next and how far apart, and how many changes it saw. */
  watch?: 'pr' | 'run' | 'test'
  target?: string
  status?: string
  next?: number
  every?: number
  changes?: number
  /** A worker's progress: step n of m from its progress tool, its last tool calls, when the status line was written. */
  step?: number
  total?: number
  lastTool?: string
  calls?: string[]
  statusAt?: number
  /** The task's secret: an answer or a stop must carry it (only the mod reads the ledger). */
  key?: string
  /** When the host gave it a worker; a worker past 90 minutes is stopped. */
  claimed?: number
  /** Stopped by the owner, the time limit or a start that failed: the worker's tool calls are denied, a report after it is late. */
  stopped?: boolean
  /** A ready report went back to the worker once, for uncommitted files or checks it did not show. */
  sentBack?: boolean
  /** The report that came after the stop is saved and sent. */
  late?: boolean
  /** A code task: its worktree is made (the last stage a stop's message names). */
  made?: boolean
  /** Waiting for the owner because the worker waits for a permission in the host session (not a question). */
  wait?: 'permission'
  /** The changes the sender has toasted. */
  seen?: number
  /** A hand-off's own brief (handoff.md's format); absent for the owner's /kiss-mini, whose brief is built from the title. */
  brief?: string
  /** /kiss-mini --now: the owner ordered it outright; the worker skips the three checks. */
  now?: boolean
  /** True: the report goes back to the sender session as one message. */
  return?: boolean
  title: string
  sender: string
  cwd: string
  state: State
  started: number
  finished?: number
  /** When a ready task was merged or delivered: prune's 7 days run from here; `finished` stays the report's time. */
  deliveredAt?: number
  host?: string
  agentId?: string
  report?: string
  /** The folder of its brief's whole text, seed and report, kept from its start; absent on a task from an older version. */
  folder?: string
  log?: string
  notified?: boolean
  /** Prune's rm failed and its error was toasted: the retries stay quiet. */
  rmToasted?: boolean
  /** A code task: its base branch, its mini/<id> branch and worktree, and what the worker's report said. */
  base?: string
  branch?: string
  worktree?: string
  diff?: string
  /** Commits on the branch past its base at the report; absent when git did not say. */
  ahead?: number
  /** The branch's last commit at the report: the host sees a merge after the branch is deleted. */
  head?: string
  tests?: string
  pr?: string
  delivered?: Delivery
  /** A delivery under way, claimed before its first git call: a second press finds it taken. */
  busy?: Delivery
  /** The task's repository (its main checkout), kept from its start (an older task: from its first Discard): a press after
   * an interrupt finds it with the worktree and the sender's folder gone. */
  repo?: string
}

declare module 'claude-code' {
  interface PluginState {
    kiss: { mini: Shaped<Task[]> }
  }
}
