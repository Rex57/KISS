// kiss-mini: /kiss-mini in every session, one background host session that runs the workers in code.
// The ledger is `$.store` (shared by every session on the machine): one key per task, one for the host.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Delivery, State, Task } from './types'

type $ = EngineInterface

const TASK = 'kiss-mini/task/'
const HOST = 'kiss-mini/host'
// One beat per host session, so a second live host never reads as a gone one.
const BEAT = 'kiss-mini/beat/'
const HOST_NAME = 'kiss-mini'
const TOAST: State[] = ['done', 'ready', 'waiting for you', 'failed']
const ENDED: State[] = ['done', 'failed']
const SUMMARY_MAX = 600
const PANE = 'kiss-mini'
const KEEP_MS = 7 * 24 * 3600_000
const WATCH_FIRST = 60_000
const WATCH_IDLE = 600_000
const WATCH_MAX = 24 * 3600_000
const CODE_MAX = 90 * 60_000
const STATUS_EVERY = 30_000
// Code workers at once: 3 from the harness (a hand-off), 1 for the owner's own /kiss-mini.
const SLOTS = { harness: 3, owner: 1 }
// The open states, in the order the pane and the band show them.
const ORDER: State[] = ['waiting for you', 'working', 'ready', 'watching']
const SHOW_ENDED = 10

// The band draws from this copy of the ledger; a timer refreshes it, as other sessions write the store.
const ledger = atom({ plugin: 'kiss', key: 'mini' } as const, [], { shape: 'mini-1' })

const isHost = async ($: $) => (await $.env.get('KISS_MINI_HOST')) === '1'
const save = ($: $, t: Task) => $.store.set(TASK + t.id, t)

async function tasks($: $): Promise<Task[]> {
  const keys = (await $.store.keys()).filter(k => k.startsWith(TASK))
  return (await Promise.all(keys.map(k => $.store.get(k)))) as Task[]
}

/** A task's folder: the one saved at its start, else (a task from an older version, or in no repository) the temporary one. */
async function folder($: $, t: Task) {
  const tmp = (await $.env.get('TMPDIR')) || '/tmp/'
  return t.folder ?? `${tmp.replace(/\/$/, '')}/kiss-mini/${t.id}`
}

/** The main checkout of the repository `dir` is in: what its common git folder names as its work tree (a submodule's,
 * whose git folder is in its superproject's .git and sets core.worktree), else that folder minus `/.git`; undefined when git fails. */
async function mainOf($: $, dir: string) {
  const git = (at: string, ...args: string[]) => $.process.run(['git', '-C', at, 'rev-parse', ...args], { timeoutMs: 120_000 }).catch(() => undefined)
  const common = await git(dir, '--path-format=absolute', '--git-common-dir')
  if (common?.exitCode !== 0) return undefined
  const top = await git(common.stdout.trim(), '--show-toplevel')
  return top?.exitCode === 0 ? top.stdout.trim() : common.stdout.trim().replace(/\/\.git$/, '')
}

/** D1: a code task's worktree, beside the harness worktrees in its main checkout, so a restart keeps it,
 * and that main checkout as its repository (run 15 D1), kept from its start; a folder git cannot answer is never kept. */
const worktreeOf = async ($: $, cwd: string, id: string) => {
  const repo = await mainOf($, cwd)
  return { repo, worktree: `${repo ?? cwd}/.kiss/worktrees/mini-${id}` }
}

/** D1: `.kiss/` in the repo's exclude file once, so the worktree and the task's folder never show in `git status`. Its caller ignores a failure (D14). */
async function exclude($: $, t: Task) {
  // Asked in the main checkout, whose .kiss/ holds both (a subfolder or another worktree may read other rules).
  const repo = (await mainOf($, t.cwd)) ?? t.cwd
  const git = (...args: string[]) => $.process.run(['git', '-C', repo, ...args], { timeoutMs: 120_000 })
  if ((await git('check-ignore', '-q', '.kiss/')).exitCode !== 1) return
  const path = (await git('rev-parse', '--path-format=absolute', '--git-path', 'info/exclude')).stdout.trim()
  if (!path) return
  // An append, never a read and rewrite: the owner's lines keep every byte (the fs API reads and writes only UTF-8 text).
  // Its folder first: an empty `git init` template has no info/.
  await $.process.run(['sh', '-c', 'mkdir -p "${1%/*}" && { [ -s "$1" ] && [ -n "$(tail -c 1 "$1")" ] && echo >> "$1"; echo .kiss/ >> "$1"; }', 'sh', path], { timeoutMs: 120_000 })
}

const STATE = /^State:\s*(ready|done|failed|waiting for you)\b/im
/** The worker's report: its State line and its Summary (up to the next field), cut to 600 characters. */
export function parseReport(answer: string, kind?: Task['kind']): { state: State; summary: string } {
  if (!answer.trim()) return { state: 'failed', summary: 'the worker returned no answer' }
  const state = STATE.exec(answer)?.[1]?.toLowerCase() as State | undefined
  const summary = /^Summary:\s*([\s\S]*?)(?=^\w[\w ]*:|\n\n|$(?![\s\S]))/im.exec(answer)?.[1]?.trim() ?? answer.trim()
  // A question answered with no State line is an answer: done. A change with none is not known to be done.
  return { state: state ?? (kind === 'question' ? 'done' : 'failed'), summary: summary.slice(0, SUMMARY_MAX) }
}

const BRIEF_MAX = 1500
const NO_HOST = 'could not start a host'
const HOST_GONE = 3 * 60_000
// A command that pushes, merges or opens a pull request: git's push or merge subcommand after any options (quoted
// text, such as a commit message, is not read), gh pr create|merge|ready, or a gh api call that writes to `pulls`.
const GIT_DELIVERS = /\bgit(?:\s+(?:-C\s*\S+|-c\s+\S+|--?[\w-]+(?:=\S+)?))*\s+(?:subtree\s+)?(?:push|merge)(?=\s|$|[;&|)'"`<>])/
// A git alias that is push or merge under another name.
const GIT_ALIAS = /\bgit\b[^;&|]*-c\s*['"]?alias\.[\w-]+=[^;&|]*\b(?:push|merge)\b/
const GH_DELIVERS = /\bgh\s+pr\s+(?:create|merge|ready)\b|\bgh\s+api\b(?=[^;&|]*pulls\/\d+\/merge)|\bgh\s+api\b(?=[^;&|]*pulls)(?=[^;&|]*(?:-X\s*POST|--method[\s=]POST|\s-[fF]\s|--(?:raw-)?field|--input))/
// Quoted text is not read (a commit message), except where a shell (after its first flag that holds c) or eval runs it
// as a command, and the $(...) or backtick text inside double quotes.
const RUNS_TEXT = /\b(?:(?:bash|sh|zsh)(?:\s+-[a-zA-Z]+)*?\s+-[a-zA-Z]*c[a-zA-Z]*|eval)\s+(?:'([^']*)'|"((?:[^"\\]|\\.)*)")/g
const RUNS_IN_QUOTES = /\$\(|`/
// A $(...) that may hold quotes of its own and one more level of parentheses.
const SUB = /\$\((?:[^()'"]|'[^']*'|"(?:[^"\\]|\\.)*"|\([^()]*\))*\)/.source
// A double-quoted word. A $ that starts no SUB (deeper parentheses) is a character, so each $ has one reading and a
// quote that never closes cannot backtrack for long.
const DQ = new RegExp(`"((?:[^"\\\\$\`]|\\\\.|${SUB}|\`[^\`]*\`|(?!${SUB})\\$)*)"`)
// A line that feeds a heredoc to a shell or eval (bash <<EOF, cat <<EOF | sh): its body runs.
const RUNS_SHELL = /(?:^|[\s;&|(`])(?:[^\s;&|()`]*\/)?(?:bash|sh|zsh|eval)(?=$|[\s;&|)`<>])/
// One step of shellText: an escaped character, quoted text in '...' or $'...', an opening $((, ((, $( or ${, a <<<, a
// heredoc's << with its name, or any other character.
const PIECE = /\\[\s\S]|\$'(?:[^'\\]|\\[\s\S])*'|'[^']*'|\$?\(\(|\$[({]|<<<|<<(-?)[ \t]*(?:(['"])(.+?)\2|\\?([A-Za-z_][\w.-]*))|[\s\S]/y
/** `command` without its comments and its heredoc bodies (text, such as a commit message), except a body a shell or eval
 * runs, and the $(...) and backtick text of a body whose name has no quote; each delimiter line stays. One pass reads quotes, comments and heredocs, so none hides another. */
function shellText(command: string, body?: 'runs' | 'expands'): string {
  let out = ''
  // What closes each part that is open: ) and $) (a subshell and $(...)), + (each parenthesis of arithmetic, where << is a
  // shift and # no comment), }, "} (a ${...} inside double quotes), << (a body that only expands), and the quote characters.
  const open: string[] = body === 'expands' ? ['<<'] : []
  const depth = open.length
  // Of a body that only expands, just what a shell runs in it is kept.
  const kept = () => body !== 'expands' || open.includes('$)') || open.includes('`')
  const heredocs: { name: string; tabs: boolean; expands: boolean; runs?: boolean }[] = []
  let wordStart = true
  for (let i = 0; i < command.length; ) {
    const top = open[open.length - 1]
    const inCommand = top === undefined || [')', '$)', '`'].includes(top)
    if (inCommand && wordStart && command[i] === '#') {
      // A comment in backticks ends with them.
      while (i < command.length && command[i] !== '\n' && !(command[i] === '`' && open.includes('`'))) i++
      continue
    }
    PIECE.lastIndex = i
    const m = PIECE.exec(command)!
    const name = m[3] ?? m[4]
    const quoted = top === '"' || top === '"}' || top === '<<'
    // In double quotes ' (( and << are characters; outside a command << starts no heredoc.
    const piece = (quoted && /^(?:\$?'|\(\(|<<)/.test(m[0])) || (name !== undefined && !inCommand) ? m[0][0]! : m[0]
    const before = kept()
    if (before) out += piece
    i += piece.length
    let starts = /^(?:[\s;&|(]|\$\()$/.test(piece)
    if (piece === '"') {
      if (top === '"') open.pop()
      else if (top !== '<<') open.push('"')
    } else if (piece === '`') {
      starts = !open.includes('`')
      if (starts) open.push('`')
      else open.length = open.lastIndexOf('`')
    } else if (piece === "'" && !quoted) open.push("'")
    else if (piece === '${') open.push(quoted ? '"}' : '}')
    else if (piece === '$(') open.push('$)')
    else if (piece === '$((' || (piece === '((' && (inCommand || top === '+'))) open.push('+', '+')
    else if (piece === '(' && (inCommand || top === '+')) open.push(top === '+' ? '+' : ')')
    else if (piece === '}' && (top === '}' || top === '"}')) open.pop()
    else if (piece === ')' && !quoted) {
      // After $(...) the word goes on: a # there is a character.
      starts = top !== '$)' && top !== '+'
      if (top === ')' || !starts) open.pop()
    } else if (name !== undefined && inCommand) heredocs.push({ name, tabs: m[1] === '-', expands: !m[2] && !piece.includes('\\') })
    else if (piece === '\n' && inCommand && heredocs.length > 0) {
      const runs = RUNS_SHELL.test(out.slice(out.lastIndexOf('\n', out.length - 2) + 1))
      for (const h of heredocs) h.runs ??= runs
      // One body; the new line after its delimiter starts the next one.
      const h = heredocs.shift()!
      const lines = command.slice(i).split('\n')
      const n = lines.findIndex(l => (h.tabs ? l.replace(/^\t+/, '') : l) === h.name)
      // No line ends it: its name was not read as the shell reads it, so all the rest may be commands, whatever quotes it holds.
      if (n < 0) return out + command.slice(i).replace(/['"`]/g, ' ')
      const body = lines.slice(0, n).map(l => `${l}\n`).join('')
      if (h.expands) out += shellText(body, 'expands')
      if (h.runs) out += shellText(body, 'runs')
      out += lines[n]!
      i += body.length + lines[n]!.length
    }
    if (piece !== '\\\n') wordStart = starts
    if (before !== kept()) out += before ? '\n' : piece
  }
  // A body with a quote that never closes is data (bash x.sh <<EOF): with no quote left in it, it hides nothing after it.
  return body && open.length > depth ? command.replace(/['"`]/g, ' ') : out
}
function delivers(raw: string) {
  const command = shellText(raw)
  return GIT_DELIVERS.test(command.replace(new RegExp(`'[^']*'|${DQ.source}`, 'g'), "''")) ||
    [...command.matchAll(RUNS_TEXT)].some(m => GIT_DELIVERS.test(shellText(m[1] ?? m[2]!.replace(/\\(.)/g, '$1')))) ||
    [...command.matchAll(new RegExp(DQ.source, 'g'))].some(m => RUNS_IN_QUOTES.test(m[1]!) && GIT_DELIVERS.test(m[1]!)) ||
    GIT_ALIAS.test(command) || GH_DELIVERS.test(command)
}
// D1, D2: a code or bug worker writes only in its worktree; outside it, git only reads.
const ONLY_WORKTREE = 'kiss-mini: a worker writes only in its worktree'
const GIT_READS = ['status', 'log', 'diff', 'show', 'rev-parse', 'rev-list', 'ls-files', 'cat-file', 'blame', 'grep', 'merge-base', 'describe']
/** The rule on a question's git, in the same words in its brief, its denial and handoff.md. */
const QUESTION_GIT = `a question runs only these git commands: ${GIT_READS.join(', ')}`
// A command whose words are text or names: `git` among them runs nothing (grep -rn git src).
const TAKES_WORDS = /(?:^|\/)(?:[ef]?grep|rg|ag|ack|echo|printf|ls|cat|head|tail|wc|which|type|man|codegraph|sed|diff|pytest|find)$/
// What may stand before a segment's command word: a VAR=value, a redirection with its target, a shell word.
const BEFORE_COMMAND = /^(?:\w+(?:\[.*\])?\+?=.*|(?:\d*|\{\w+\})[<>].*|if|then|elif|else|while|until|do|!|\{|time)$/s
/** Whether the command word of `seg` only reads its words as names or text, and so does the header of a for or case; every
 * other command (sudo, env, xargs, an unknown one) may run them. */
function takesWords(seg: string[]): boolean {
  let k = 0
  // A redirection sign on its own has its target in the next word.
  for (; k < seg.length && BEFORE_COMMAND.test(seg[k]!); k++) if (/^(?:\d*|\{\w+\})[<>]+[&|]?$/.test(seg[k]!)) k++
  const word = seg[k] ?? ''
  if (word === 'for' || word === 'case') return seg[k + 2] === 'in'
  return TAKES_WORDS.test(word) && !(word.endsWith('find') && seg.some(a => /^-(?:exec|ok)(?:dir)?$/.test(a)))
}
const FILE_TOOLS = ['Edit', 'Write', 'NotebookEdit']
/** macOS's `/private/var|tmp` spelling (git's) read as `/var|tmp`. */
const unprivate = (p: string) => p.replace(/^\/private(?=\/(?:var|tmp)(?:\/|$))/, '')
/** Whether `git worktree list --porcelain`'s output lists the worktree `wt`. */
const lists = (porcelain: string, wt: string) => porcelain.split('\n').some(l => l.startsWith('worktree ') && unprivate(l.slice(9)) === unprivate(wt))
/** The changes in `git status --porcelain`'s output; the index the seed made (`?? .codegraph/`) is no change of the worker's. */
const changed = (porcelain: string) => porcelain.split('\n').filter(l => l.trim() && l.trim() !== '?? .codegraph/')
/** Whether a `git branch --list <branch>` that worked names nothing: the branch is deleted. */
const branchDeleted = (list?: { exitCode: number; stdout: string }) => list?.exitCode === 0 && list.stdout.trim() === ''
/** `p` from the folder `base`, with `.` and `..` resolved and `/private/var|tmp` read as `/var|tmp`; undefined when `~`
 * or a variable other than $PWD leaves it unknown. */
function resolve(base: string | undefined, p: string): string | undefined {
  const full = p.replace(/^\$\{?PWD\}?(?=\/|$)/, base ?? '$')
  if (/^~|[$`]/.test(full) || (!full.startsWith('/') && base === undefined)) return undefined
  const parts: string[] = []
  for (const part of (full.startsWith('/') ? full : `${base}/${full}`).split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return unprivate(`/${parts.join('/')}`)
}
const inside = (p: string | undefined, wt: string | undefined) => !!p && !!wt && (p === wt || p.startsWith(`${wt}/`))
/** A shell command's words, cut into segments at each operator (; & | ( ) a backtick, a new line; not the & or | of a
 * redirection, >& <& >|); an unquoted < or > starts a word, with the number before it; quoted text is part of a word, never
 * an operator or a word of its own. What follows a $(...) or backtick text starts with an empty word: it goes on with that
 * command and is none of its own. */
const WORDS = new RegExp([/'([^']*)'/.source, DQ.source, /\\(.)|([;&|()`\n])|(\s)|([^\s'"\\;&|()`<>]+)|([<>]*>[&|]?|<+&?)/.source].join('|'), 'g')
function segments(command: string): string[][] {
  const all: string[][] = [[]]
  let word: string | undefined
  // Each open parenthesis: whether it is a $(...), <(...) or >(...).
  const subs: boolean[] = []
  let ticks = false
  const end = () => {
    if (word !== undefined) all[all.length - 1]!.push(word)
    word = undefined
  }
  const joined = command.replace(/\\\n/g, '')
  for (const m of joined.matchAll(WORDS)) {
    if (m[4]) {
      end()
      if (m[4] === '(') subs.push(/[$<>]/.test(joined[m.index - 1] ?? ''))
      if (m[4] === '`') ticks = !ticks
      all.push((m[4] === ')' && subs.pop()) || (m[4] === '`' && !ticks) ? [''] : [])
    } else if (m[5]) end()
    else {
      // $(...) and backtick text inside double quotes runs, before the command that holds the word.
      if (m[2] && RUNS_IN_QUOTES.test(m[2])) all.splice(all.length - 1, 0, ...segments(m[2]))
      if (m[7] && !/^(?:\d+|\{\w+\})$/.test(word ?? '')) end()
      word = (word ?? '') + (m[1] ?? m[2]?.replace(/\\(.)/g, '$1') ?? m[3] ?? m[6] ?? m[7])
    }
  }
  end()
  return all
}
/** Whether a git command in `command`, run from `dir`, writes in a folder outside `wt`: its -C folders (each from the one
 * before), --git-dir, --work-tree, GIT_DIR= and GIT_WORK_TREE=, after a cd or pushd; bash|sh|zsh -c and eval text runs too. */
function gitOutside(command: string, dir: string | undefined, wt: string | undefined, env: Record<string, string | undefined> = {}): boolean {
  for (const seg of segments(shellText(command))) {
    for (let i = 0; i < seg.length; i++) {
      const w = seg[i]!
      const set = /^(GIT_DIR|GIT_WORK_TREE)=(.*)$/s.exec(w)
      if (set) env[set[1]!] = resolve(dir, set[2]!)
      else if (w === 'cd' || w === 'pushd') {
        // -- and the flags are no folder; cd - (the host's folder, after the mod's cd) and pushd +N leave it unknown.
        const to = seg.slice(i + 1).find(a => !/^(?:-[LPe@]+|--)$/.test(a)) ?? '~'
        dir = /^[-+]/.test(to) ? undefined : resolve(dir, to)
      } else if (/(?:^|\/)(?:bash|sh|zsh)$/.test(w)) {
        // The text after the shell's first flag that holds c (bash -e -c, /bin/sh -xc) runs.
        const c = seg.findIndex((a, k) => k > i && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a))
        if (c > 0 && gitOutside(seg[c + 1] ?? '', dir, wt, { ...env })) return true
      } else if (w === 'eval' && gitOutside(seg.slice(i + 1).join(' '), dir, wt, { ...env })) return true
      else if ((w === 'git' || w.endsWith('/git')) && !takesWords(seg)) {
        const folders = Object.keys(env).map(k => env[k])
        let here = dir
        let sub: string | undefined
        let j = i + 1
        for (; j < seg.length && sub === undefined; j++) {
          const a = seg[j]!
          const eq = a.startsWith('--') ? a.indexOf('=') : -1
          const [opt, given] = eq > 0 ? [a.slice(0, eq), a.slice(eq + 1)] : /^-C./.test(a) ? ['-C', a.slice(2)] : [a, undefined]
          const value = () => given ?? seg[++j] ?? ''
          if (opt === '-C' || opt === '--git-dir' || opt === '--work-tree') {
            const v = value()
            // An unquoted $(...) or backtick value cuts the command there: its folder is unknown and its verb unseen.
            if (v === '' || v === '$') return true
            if (opt === '-C') here = resolve(here, v)
            else folders.push(resolve(here, v))
          }
          else if (['-c', '--namespace', '--config-env'].includes(opt)) value()
          else if (!a.startsWith('-')) sub = a
        }
        const args = seg.slice(j)
        // D22: refs/stash and the worktree list are shared by every worktree, so a worker's stash or worktree change
        // reaches outside from anywhere. --output writes a file, also from a read verb (diff, log, show).
        if (sub === 'stash' || (sub === 'worktree' && args[0] !== 'list')) return true
        const output = args.flatMap((a, k) => (a === '--output' ? [args[k + 1] ?? ''] : a.startsWith('--output=') ? [a.slice(9)] : []))
        if (sub !== undefined && (!GIT_READS.includes(sub) || output.length > 0) &&
          [here, ...folders, ...output.map(o => resolve(here, o))].some(f => !inside(f, wt))) return true
      }
    }
  }
  return false
}
/** Whether a worker's tool call writes outside its worktree `wt`; with no `wt` known, every write does. A Bash or Monitor command
 * starts in the host's folder, unknown here: only the mod's cd before it puts it in the worktree. */
function writesOutside(e: Record<string, unknown>, worktree?: string): boolean {
  const wt = worktree === undefined ? undefined : resolve('/', worktree)
  if (FILE_TOOLS.includes(String(e.tool))) return !inside(resolve(wt, String(e.file_path ?? e.notebook_path ?? '')), wt)
  return ['Bash', 'Monitor'].includes(String(e.tool)) && gitOutside(String(e.command ?? ''), undefined, wt)
}
// A GitHub tool of an MCP server that writes (a pull request, a merge, a push).
const GITHUB_WRITES = /^mcp__.*github.*__.*(?:create|merge|update|push|delete)/i
const NOT_GIVEN = 'not given: read the files the first line names.'
const TEXT_MIN = 200

const isCode = (t: Task) => t.kind === 'code' || t.kind === 'bug'
/** What starts a worker's Bash command (D21, D24): a cd to its own folder `home` (a question: its checkout, after the
 * export that turns off the Python and pytest caches). The brief names it; the mod puts it before a command that lacks it. */
const bashPrefix = (t: Task, home = `'${(t.worktree ?? t.cwd).replace(/'/g, `'\\''`)}'`) =>
  `${t.kind === 'question' ? 'export PYTHONDONTWRITEBYTECODE=1 PYTEST_ADDOPTS="-p no:cacheprovider"; ' : ''}cd ${home} && `

/** A path in the task's checkout, named from the brief's Checkout field: a long checkout path would cost the task text each time. */
const fromCheckout = (t: Task, path: string) => (path.startsWith(`${t.cwd}/`) ? `<Checkout>${path.slice(t.cwd.length)}` : path)

/** The brief; `text` is the part that may be cut: the owner's task text, or a hand-off's own brief. */
function briefLines(t: Task, text: string, rules: string, dir: string, seed = false, short = false) {
  // Short: the lines that only say "not given" go first, before any of the task's own text.
  const given = (line: string) => !(short && line.endsWith(NOT_GIVEN))
  const where = [...(isCode(t)
    ? [`Checkout: ${t.cwd}    Base: ${t.base}    Branch: ${t.branch}    Worktree: ${fromCheckout(t, t.worktree!)}`, `Task folder: ${dir}`]
    : [`Checkout: ${t.cwd} (read only)    Task folder: ${dir}`]),
  // The folder by its field's name: the path is on the line above, and a second copy would cost the task text its length.
  `Bash: ${bashPrefix(t, isCode(t) ? "'<Worktree>'" : "'<Checkout>'")}<command>`,
  ...(isCode(t) ? [] : [`Git: ${QUESTION_GIT}`]),
  // $PWD is W: the worker starts in its worktree (a question: its checkout); after a cd into the Checkout, -p "$PWD"
  // would query the base branch's index. Two full paths here would cost the task text 150 characters.
  ...(seed ? ['CodeGraph (never cd first): codegraph explore|node|callers -p "$PWD" <names>; codegraph sync -q "$PWD" after edits; seed: seed.md in the Task folder'] : [])]
  // The report's first line and the progress tool are in the brief itself: a worker may not open the Rules file.
  const rule = `Final message: ${isCode(t) ? '"State: ready|failed|waiting for you", then Summary:, Branch:, Tests:' : '"State: done|failed|waiting for you", then Summary:'}. Call mcp__kiss__progress (step, total) at each step.`
  if (t.brief !== undefined) {
    return [`# Mini task ${t.id}: ${t.title.slice(0, 120)}`, `Kind: ${t.kind}`, ...where, `Return: ${t.return ? 'harness' : 'owner'}    Checks: run`, `Rules: ${rules}`, rule, text].join('\n')
  }
  const head = [`# Mini task ${t.id}: ${text}`, `Kind: ${t.kind}`, ...where, `Return: owner    Checks: ${t.now ? 'skip (owner)' : 'run'}`, `Rules: ${rules}`, rule]
  if (t.kind === 'question') {
    return [...head,
      "Summary: answer the owner's question in the first line.",
      `Current behaviour: ${NOT_GIVEN}`,
      'Expected behaviour: an answer, with no change to any file.',
      `Key interfaces: ${NOT_GIVEN}`,
      'Acceptance checks:',
      '- The answer names the files and lines it rests on.',
      'Out of scope: any change to a file.',
      'Suggested skills: research',
    ].filter(given).join('\n')
  }
  return [...head,
    'Summary: the change the first line asks for.',
    `Current behaviour: ${NOT_GIVEN}`,
    'Expected behaviour: as the first line says.',
    `Key interfaces: ${NOT_GIVEN}`,
    'Acceptance checks:',
    "- A test or a command shows the change works; the project's tests pass.",
    `- One commit on ${t.branch}; nothing pushed or merged.`,
    '- The full text ends with a "## Pull request body" section.',
    'Out of scope: anything the first line does not ask for.',
    'Suggested skills: ponytail first, tdd, CodeGraph; pr for the pull request body',
  ].filter(given).join('\n')
}

/** The brief in handoff.md's format, at most 1,500 characters: a text that does not fit is cut, its whole text is in the task folder. */
function brief(t: Task, rules: string, dir: string, seed = false): { text: string; whole: string; isCut: boolean } {
  const whole = t.brief ?? t.title
  dir = fromCheckout(t, dir)
  const full = briefLines(t, whole, rules, dir, seed)
  if (full.length <= BRIEF_MAX) return { text: full, whole, isCut: false }
  const short = briefLines(t, whole, rules, dir, seed, true)
  if (short.length <= BRIEF_MAX) return { text: short, whole, isCut: false }
  const more = '... (whole text: task.md in the Task folder)'
  // At least the first 200 characters of the task's own text stay in the brief.
  // shortcut: a brief can pass 1,500 characters when the paths alone leave less than 200 characters for the task text;
  // upgrade: shorten the paths in the brief, for example to names relative to the task folder.
  const room = Math.max(TEXT_MIN, BRIEF_MAX - briefLines(t, '', rules, dir, seed, true).length - more.length)
  return { text: briefLines(t, whole.slice(0, room) + more, rules, dir, seed, true), whole, isCut: true }
}

/** Host: when the checkout has a CodeGraph index, indexes the worker's worktree and saves `codegraph explore` on the task's words as T/seed.md. */
async function seedFile($: $, t: Task, dir: string): Promise<boolean> {
  // The index sits at the repo's root, also when the task started in a subfolder.
  const top = (await $.process.run(['git', '-C', t.cwd, 'rev-parse', '--show-toplevel']).catch(() => undefined))?.stdout.trim() || t.cwd
  const w = t.worktree ?? top
  // A missing or slow codegraph is no seed, never a failed task. Stdin is closed: `init` must not wait for an answer.
  const cg = (...argv: string[]) => $.process.run(['codegraph', ...argv], { cwd: w, timeoutMs: 600_000, stdin: '' }).catch(() => undefined)
  // The checkout's own index, by CodeGraph's JSON status (no colour codes): initialized, its project, no worktree mismatch.
  let status: { initialized?: unknown; projectPath?: unknown; worktreeMismatch?: unknown } | undefined
  try {
    status = JSON.parse((await cg('status', '-j', top))?.stdout ?? '')
  } catch {
    return false
  }
  if (status?.initialized !== true || status.projectPath !== top || status.worktreeMismatch) return false
  if (w !== top && (await cg('init', w))?.exitCode !== 0) return false
  const r = await cg('explore', '-p', w, t.title.slice(0, 200))
  if (r?.exitCode !== 0 || !r.stdout.trim()) return false
  await $.fs.write(`${dir}/seed.md`, r.stdout)
  return true
}

/** A field's text and items: its own line plus a list right under it (also after one blank line), a wrapped item joined. */
function fieldItems(text: string, name: string): string[] {
  const lines = text.split('\n')
  const at = lines.findIndex(l => l.startsWith(`${name}:`))
  if (at < 0) return []
  const parts = [lines[at]!.slice(name.length + 1).trim()]
  const item = /^\s*[-*+]\s+/
  let i = at + 1 + (lines[at + 1]?.trim() === '' ? 1 : 0)
  for (; /^\s+\S|^[-*+]\s/.test(lines[i] ?? ''); i++) {
    if (item.test(lines[i]!)) parts.push(lines[i]!.replace(item, '').trim())
    else parts[parts.length - 1] = `${parts[parts.length - 1]} ${lines[i]!.trim()}`.trim()
  }
  return parts.filter(Boolean)
}
/** The report's Tests field on one line, cut to the summary limit. */
const reportTests = (answer: string) => fieldItems(answer, 'Tests').join('; ').slice(0, SUMMARY_MAX) || 'not reported'

/** The acceptance checks of a hand-off's brief that the report's Tests field does not hold; spaces and backticks do not count. */
function notShown(t: Task, answer: string) {
  const plain = (s: string) => s.replace(/[\s`]/g, '')
  const shown = plain(fieldItems(answer, 'Tests').join(' '))
  return fieldItems(t.brief ?? '', 'Acceptance checks').filter(check => !shown.includes(plain(check)))
}

/** The report as the sender reads it: the report format's lines, the summary cut to 600, the log in the task folder. */
function reportMessage(t: Task, answer: string) {
  const line = (name: string, none: string) => new RegExp(`^${name}:.*$`, 'm').exec(answer)?.[0] ?? `${name}: ${none}`
  return [
    `kiss-mini task ${t.id} (${t.kind}): ${t.title.slice(0, 120)}`,
    `State: ${t.state}`,
    // D12: only the owner's press answers a worker; the sender must not start a redo while it waits.
    ...(t.state !== 'waiting for you' ? [] : [t.wait === 'permission' ? `Answer: the owner allows or refuses it in the host session: claude attach ${(t.host ?? '').slice(0, 8)}` : 'Answer: the owner types it in the /kiss-mini pane; no agent can answer a worker.']),
    `Summary: ${t.report ?? ''}`,
    // A worker that names no branch: the task's own, with the commits counted at its report.
    line('Branch', isCode(t) && t.branch && t.diff !== undefined ? `${t.branch} (${t.ahead ?? 'unknown'} commits)` : 'none'),
    `Tests: ${reportTests(answer)}`,
    `Full log: ${t.log}`,
  ].join('\n')
}

/** Copies the ledger into the band's state and toasts each of this session's tasks that reached a state for the owner. */
async function refresh($: $) {
  const list = await tasks($)
  await update($, ledger, () => list)
  const me = await $.session.id()
  for (const t of list) {
    if (t.sender !== me) continue
    if ((t.changes ?? 0) > (t.seen ?? 0)) {
      await save($, { ...((await $.store.get(TASK + t.id)) as Task), seen: t.changes })
      $.ui.toast(`kiss-mini ${t.id} watch: ${t.title} is ${t.status}`)
    }
    if (t.notified || !TOAST.includes(t.state)) continue
    await save($, { ...(await $.store.get(TASK + t.id) as Task), notified: true })
    $.ui.toast(`kiss-mini ${t.id} ${t.state}: ${t.title}${t.kind === 'watch' && t.report ? ` - ${t.report}` : ''}`)
  }
}

/** Removes an ended task's folder; false when the removal failed and the entry must wait. A path not of the exact form removes nothing. */
async function removeFolder($: $, t: Task) {
  const dir = t.folder === undefined && t.log !== undefined ? t.log.replace(/\/[^/]*$/, '') : await folder($, t)
  const parts = dir.split('/')
  // <main>/.kiss/mini/<id>, or <a temporary folder>/kiss-mini/<id>; an empty id or "." would name the folder of every task.
  const exact = !!t.id && [`/.kiss/mini/${t.id}`, `/kiss-mini/${t.id}`].some(end => dir.endsWith(end))
  if (!exact || !dir.startsWith('/') || parts.includes('..') || parts.includes('.')) return true
  const r = await $.process.run(['rm', '-rf', '--', dir]).catch(() => undefined)
  if (r && r.exitCode !== 0 && !t.rmToasted) {
    await save($, { ...((await $.store.get(TASK + t.id)) as Task), rmToasted: true })
    $.ui.toast(`kiss-mini ${t.id}: its folder stays, rm failed: ${r.stderr.trim().slice(0, 200)}`)
  }
  return r?.exitCode === 0
}

/** Host: the ledger forgets ended tasks after 7 days, each with its folder; one that still holds a worktree or a branch waits for its Discard. */
async function prune($: $) {
  const now = await $.clock.now()
  for (const t of await tasks($)) {
    if (ENDED.includes(t.state) && !holds(t) && (t.deliveredAt ?? t.finished ?? t.started) < now - KEEP_MS && await removeFolder($, t)) await $.store.delete(TASK + t.id)
  }
}

/** What a watch checks: `pr <n>`, `run <id>`, or else a test command. */
function watchOf(words: string[]) {
  const what = words[0] === 'pr' || words[0] === 'run' ? words[0] : 'test'
  return { watch: what as Task['watch'], target: (what === 'test' ? words : words.slice(1)).join(' ') }
}

/** Host: one check of a watch, by gh or the command itself; no model is asked. */
async function look($: $, t: Task): Promise<{ state: State; status: string }> {
  const run = (argv: string[]) => $.process.run(argv, { cwd: t.cwd, timeoutMs: 600_000 })
  if (t.watch === 'test') {
    const r = await run(['sh', '-c', t.target!])
    const last = `${r.stdout}\n${r.stderr}`.trim().split('\n').slice(-5).join(' · ')
    return r.exitCode === 0 ? { state: 'done', status: 'passed' } : { state: 'failed', status: `exit ${r.exitCode}: ${last}`.slice(0, SUMMARY_MAX) }
  }
  const r = t.watch === 'pr'
    ? await run(['gh', 'pr', 'view', t.target!, '--json', 'state', '-q', '.state'])
    : await run(['gh', 'run', 'view', t.target!, '--json', 'status,conclusion', '-q', '.status+" "+.conclusion'])
  // A gh that fails (network, auth) is no change: the watch checks again later.
  if (r.exitCode !== 0) return { state: 'watching', status: t.status ?? `gh: ${r.stderr.trim().slice(0, 200)}` }
  const [st = '', end = ''] = r.stdout.trim().toLowerCase().split(/\s+/)
  if (t.watch === 'pr') return st === 'merged' || st === 'closed' ? { state: 'done', status: st } : { state: 'watching', status: st }
  if (st !== 'completed') return { state: 'watching', status: st }
  return end === 'success' ? { state: 'done', status: 'passed' } : { state: 'failed', status: end || 'failed' }
}

/** What a git command in `dir` prints; undefined when it fails or cannot run. */
const gitOut = ($: $, dir: string, args: string[]) => $.process.run(['git', '-C', dir, ...args]).then(r => (r.exitCode === 0 ? r.stdout : undefined), () => undefined)

/** The files changed and not committed in a code task's worktree: "none" when clean, "unknown" when git does not say. */
async function uncommitted($: $, t: Task) {
  const status = t.worktree && (await gitOut($, t.worktree, ['status', '--porcelain', '--untracked-files=normal']))
  return status === undefined ? 'unknown' : changed(status).map(l => l.slice(3)).join(', ').slice(0, SUMMARY_MAX) || 'none'
}

/** What a delivered task's worktree holds, asked right before its remove: `git worktree remove --force` deletes any file in it.
 * Uncommitted and unknown keep it; gone: a list that worked, in `repo`, no longer names it. */
async function heldBy($: $, repo: string, wt: string): Promise<'clean' | 'uncommitted' | 'unknown' | 'gone'> {
  // `normal` whatever status.showUntrackedFiles says.
  const status = await gitOut($, wt, ['status', '--porcelain', '--untracked-files=normal'])
  if (status !== undefined) return changed(status).length > 0 ? 'uncommitted' : 'clean'
  const list = await gitOut($, repo, ['worktree', 'list', '--porcelain'])
  return list !== undefined && !lists(list, wt) ? 'gone' : 'unknown'
}
/** Why and where a delivered task's worktree stays. */
const keptWords = (held: 'uncommitted' | 'unknown', wt: string) => `worktree kept, ${held === 'unknown' ? 'git could not read it' : 'it has uncommitted changes'}: ${wt}`

/** Host: how far a task came, as lines for its stop's message; "unknown" for what git does not give. */
async function howFar($: $, t: Task) {
  const stage = `Last stage: ${t.agentId ? 'worker started' : t.made ? 'worktree made' : 'claimed'}`
  if (!isCode(t) || !t.branch || !t.worktree) return [stage, 'Branch: none']
  const ahead = (await gitOut($, t.repo ?? t.cwd, ['rev-list', '--count', `${t.base}..${t.branch}`]))?.trim()
  return [stage, `Branch: ${t.branch} (${ahead ?? 'unknown'} commits)`, `Uncommitted: ${await uncommitted($, t)}`,
    // A waiting worker's worktree is named with what to do with it, under the summary.
    ...(t.state === 'waiting for you' ? [] : [`Worktree: ${t.worktree}`])]
}

/** Host: ends a task's worker by denying its every tool call; a report after it is a late one. A slot frees. */
async function stop($: $, t: Task, why: string) {
  // The first stop stands: a start that fails after it changes nothing.
  if (t.stopped) return
  const stopped: Task = { ...t, state: 'failed', report: why, stopped: true, finished: await $.clock.now() }
  await save($, stopped)
  // A stopped waiting worker's work stays in its worktree: point the sender there, not at a redo from the base.
  const kept = t.state === 'waiting for you' && t.worktree ? `\nWorktree: ${t.worktree} (branch ${t.branch}) holds the waiting worker's work: reuse it or Discard it in the pane.` : ''
  if (t.return) {
    const far = await howFar($, t)
    const text = reportMessage({ ...stopped, log: t.log ?? 'none' }, '').replace(/^Summary:.*$/m, s => s + kept).replace(/^Branch:.*$/m, () => far.join('\n'))
    await $.session.send({ to: { sessionId: t.sender }, text }).catch(() => {})
  }
  for (const x of await tasks($)) if (!x.host) await run($, x.id)
  await refresh($)
}

/** Host: a stopped task's report that still came: saved and sent once, marked late. The task stays as its stop left it. */
async function late($: $, t: Task, answer: string) {
  if (t.late || !answer.trim()) return
  const first = `late report, after its stop: ${t.report}`
  const log = `${await folder($, t)}/report.md`
  await $.fs.write(log, `${first}\n\n${answer}`)
  await save($, { ...((await $.store.get(TASK + t.id)) as Task), late: true, log })
  if (t.return) await $.session.send({ to: { sessionId: t.sender }, text: `${first}\n${reportMessage({ ...t, report: parseReport(answer).summary, log }, answer)}` }).catch(() => {})
  await refresh($)
}

/** The part of a tool call's input that says what it does: a command, a path, a pattern. */
const argOf = (input: Record<string, unknown>) => [input.command, input.file_path, input.pattern, input.description, input.url].find(v => typeof v === 'string') as string | undefined
const ASKS = 'asks permission for'

/** Host: a worker's permission question: only a person at the host session can answer it. */
async function asked($: $, agentId: string, tool: string, input: Record<string, unknown>) {
  const t = (await tasks($)).find(x => x.agentId === agentId)
  if (!t || (t.state !== 'working' && t.wait !== 'permission') || t.stopped) return
  // The mod's own cd before a Bash command is no part of the question.
  const said = argOf(input) ?? JSON.stringify(input)
  const what = said.startsWith(bashPrefix(t)) ? said.slice(bashPrefix(t).length) : said
  const waiting: Task = { ...t, state: 'waiting for you', wait: 'permission', notified: false, report: `${ASKS} ${tool}: ${what.slice(0, 200)}` }
  await save($, waiting)
  if (t.return) await $.session.send({ to: { sessionId: t.sender }, text: reportMessage({ ...waiting, log: t.log ?? 'none' }, '') }).catch(() => {})
  await refresh($)
}

/** Host: the call the worker asked for ended, allowed or refused: it works again. The wait does not count toward the 90 minutes. */
async function askEnded($: $, id: string, tool: string) {
  const t = (await $.store.get(TASK + id)) as Task | undefined
  if (t?.state !== 'waiting for you' || t.wait !== 'permission' || !t.report?.startsWith(`${ASKS} ${tool}: `)) return
  await save($, { ...t, state: 'working', wait: undefined, report: undefined, notified: false, claimed: await $.clock.now() })
  await refresh($)
}

/** Host: a worker's report ends its task in the ledger; the full text goes to the task folder. */
async function report($: $, t: Task, answer: string) {
  if (t.stopped) return late($, t, answer)
  // Merged or discarded already: a last turn (a background test that ended) opens the task no more.
  if (t.delivered) return
  const { state, summary } = parseReport(answer, t.kind)
  const log = `${await folder($, t)}/report.md`
  await $.fs.write(log, answer)
  // What a ready or done report lacks (D12), as lines for the worker, then for the sender.
  const missing: string[] = []
  const fields: Partial<Task> = { state, report: summary, log, finished: await $.clock.now() }
  if (isCode(t)) {
    // In the task's own repository: a harness task's sender folder (the run's worktree) may be gone before its worker ends.
    const repo = await repoOf($, t)
    const git = async (...args: string[]) => (repo ? (await gitOut($, repo, args))?.trim() : undefined)
    fields.diff = (await git('diff', '--shortstat', `${t.base}...${t.branch}`) ?? 'unknown') || 'no change'
    const ahead = await git('rev-list', '--count', `${t.base}..${t.branch}`)
    fields.ahead = ahead === undefined ? undefined : Number(ahead)
    // D2: the branch's last commit, so the host sees a merge after the branch is deleted.
    fields.head = await git('rev-parse', t.branch!)
    fields.tests = reportTests(answer)
    fields.pr = /^## Pull request body\s*\n([\s\S]*)/m.exec(answer)?.[1]?.trim() || summary
    // D13: a change with commits that says done is ready, so its sender can deliver it; with none it stays done. A count
    // git did not give may be commits, as in `tick`.
    if (state === 'done' && (fields.ahead ?? 1) > 0) fields.state = 'ready'
    // A "done" with changed files has work that nobody would see: only its acceptance checks are not compared.
    if (fields.state === 'ready' || fields.state === 'done') {
      const files = await uncommitted($, t)
      const checks = fields.state === 'ready' ? notShown(t, answer) : []
      if (checks.length > 0) missing.push(`Checks not shown: ${checks.join('; ')}`)
      if (files !== 'none') {
        missing.push(`Uncommitted: ${files}`)
        fields.state = 'failed'
      }
      fields.report = [summary, ...missing].join('\n')
    }
  }
  // A stop may have landed while the report was written: it stands, and the report is a late one.
  const fresh = (await $.store.get(TASK + t.id)) as Task
  if (fresh.stopped) return late($, fresh, answer)
  if (missing.length > 0 && !fresh.sentBack) {
    // The first time it goes back to the worker. After an earlier ready report the time since then was no work.
    await save($, { ...fresh, state: 'working', report: undefined, sentBack: true, ...(fresh.state === 'working' ? {} : { claimed: await $.clock.now() }) })
    const text = `Your report says ${state}, but:\n${missing.join('\n')}\nCommit every change on your branch, run each check and write it with its result in the Tests line, then send the whole report again.`
    const sent = await $.session.send({ to: { agentId: fresh.agentId! }, text }).catch(() => undefined)
    if (sent?.isDelivered) return refresh($)
  }
  const done: Task = { ...fresh, ...fields }
  await save($, done)
  // A slot is free: start the tasks that wait for one.
  for (const x of await tasks($)) if (!x.host) await run($, x.id)
  if (t.return) await $.session.send({ to: { sessionId: t.sender }, text: reportMessage(done, answer) })
  await refresh($)
}

// Host: each worker's last turn end that had no State line, until its next turn ends or its work is over.
const ends = new Map<string, string>()

/** Host: a turn end with no State line is the report once the engine lists the worker as ended. While it has background
 * work the status is `waiting` (`running` for up to a second after the turn end), and the work's end starts a new turn. */
async function settle($: $) {
  if (ends.size === 0) return
  const agents = await $.agent.list()
  for (const [agentId, answer] of [...ends]) {
    const status = agents.find(a => a.id === agentId)?.status
    if (status === 'running' || status === 'waiting') continue
    ends.delete(agentId)
    const t = (await tasks($)).find(x => x.agentId === agentId)
    // Words after a report (a background test that ended later) do not change its state.
    if (t && (t.state === 'working' || t.stopped)) await report($, t, answer)
  }
}

/** Host: the branch that holds `ref`: the task's base, or, when that branch is deleted or is another task's (a stacked task: a
 * merge keeps the branch it merged), each branch that is no mini branch; undefined when none does or git does not say. */
async function mergedInto($: $, repo: string, ref: string, base: string) {
  const git = (...args: string[]) => $.process.run(['git', '-C', repo, ...args])
  const inBase = await git('merge-base', '--is-ancestor', ref, base)
  if (inBase.exitCode === 0) return base
  if (inBase.exitCode === 1 ? !base.startsWith('mini/') : !branchDeleted(await git('branch', '--list', base))) return undefined
  const holders = await git('for-each-ref', '--contains', ref, '--format=%(refname:lstrip=2)', 'refs/heads')
  // A git that fails prints no branch.
  return holders.stdout.split('\n').filter(b => b && !b.startsWith('mini/')).join(', ') || undefined
}

/** Host: checks each watch that is due; a change checks again in a minute, no change waits twice as long, up to 10 minutes. */
async function tick($: $) {
  const now = await $.clock.now()
  const me = await $.session.id()
  await orphans($)
  for (const t of await tasks($)) {
    // A ready task whose commits are already in its base was merged (by the harness, by hand): it is done. A branch
    // with no commit of its own is in its base too, so it counts only with commits at its report (a count
    // git did not give, as when the base was gone by then, may be commits). Its git runs in the
    // task's own repository: a harness task's sender folder (the run's worktree) is gone after the run's merge.
    if (isCode(t) && t.state === 'ready' && t.host === me && t.branch && t.worktree && !t.busy && (t.ahead ?? 1) > 0) {
      const repo = await repoOf($, t)
      const git = (...args: string[]) => $.process.run(['git', '-C', repo!, ...args])
      // D2: a deleted branch is checked by its last commit at the report; with none saved, the task waits for Discard.
      const listed = repo === undefined ? undefined : await git('branch', '--list', t.branch)
      const deleted = branchDeleted(listed)
      const ref = deleted ? t.head : t.branch
      const into = repo && ref ? await mergedInto($, repo, ref, t.base!) : undefined
      if (into) {
        const sha = deleted ? t.head : (await git('rev-parse', t.branch)).stdout.trim()
        // A worktree with changes nobody committed, or that git cannot read, is never forced away; one whose remove fails
        // keeps its path on the task too, so Discard still offers it.
        const held = await heldBy($, repo!, t.worktree)
        const removed = held === 'clean' && (await git('worktree', 'remove', '--force', t.worktree)).exitCode === 0
        // The owner and the sender learn what became of the worktree, and where the branch stands.
        const end = removed ? '; its worktree is removed' : held === 'gone' ? '' : `; ${keptWords(held === 'clean' ? 'unknown' : held, t.worktree)}`
        const said = deleted
          ? `kiss-mini ${t.id}: merged into ${into}; branch ${t.branch} is deleted, its last commit ${sha} is in ${into}${end}`
          : `kiss-mini ${t.id}: merged into ${into}${end}; branch ${t.branch} at ${sha}`
        $.ui.toast(said)
        if (t.return) await $.session.send({ to: { sessionId: t.sender }, text: said }).catch(() => {})
        await save($, { ...t, state: 'done', delivered: 'merge', deliveredAt: now, ...(removed || held === 'gone' ? { worktree: undefined } : {}) })
        continue
      }
    }
    if (isCode(t) && t.state === 'working' && t.host === me && t.claimed && now - t.claimed > CODE_MAX) await stop($, t, 'timed out after 90 minutes')
    if (t.kind !== 'watch' || t.state !== 'watching' || t.host !== me) continue
    if (now - t.started > WATCH_MAX) {
      await save($, { ...t, state: 'done', report: 'expired', finished: now })
      continue
    }
    if (now < (t.next ?? 0)) continue
    // Claim this check first: a slow command is not started again by the next tick while it runs.
    await save($, { ...t, next: now + WATCH_MAX })
    const { state, status } = await look($, t)
    const at = await $.clock.now()
    const moved = t.status !== undefined && status !== t.status
    // A CI run that is queued or in progress is checked every minute; elsewhere no change doubles the gap.
    const busy = t.watch === 'run' && (status === 'queued' || status === 'in_progress')
    const every = moved || busy ? WATCH_FIRST : Math.min(WATCH_IDLE, (t.every ?? WATCH_FIRST / 2) * 2)
    const ended = state !== 'watching' ? { report: status, finished: at } : {}
    // An end toasts by its state; only a change along the way counts as a change to toast.
    const changes = (t.changes ?? 0) + (moved && state === 'watching' ? 1 : 0)
    const cur = (await $.store.get(TASK + t.id)) as Task
    if (cur.state !== 'watching') continue
    await save($, { ...cur, state, status, every, next: at + every, changes, ...ended })
    if (state !== 'watching' && cur.return) {
      await $.session.send({ to: { sessionId: cur.sender }, text: reportMessage({ ...cur, state, report: status, log: 'none' }, '') })
    }
  }
  await refresh($)
}

/** Host: a task claimed by a host that is no longer the live one is the live host's now: a watch goes on, a worker's task
 * fails (its worker ended with its session) and frees its slot. */
async function orphans($: $) {
  const me = await $.session.id()
  const now = await $.clock.now()
  // A host is live while its own beat (or the shared key's, for the host that wrote it last) is under HOST_GONE old.
  const beats = new Map<string, number>()
  for (const k of (await $.store.keys()).filter(k => k.startsWith(BEAT))) {
    const beat = ((await $.store.get(k)) as { beat: number } | undefined)?.beat ?? 0
    if (now - beat < HOST_GONE) beats.set(k.slice(BEAT.length), beat)
    else await $.store.delete(k)
  }
  const shared = (await $.store.get(HOST)) as { sessionId: string; beat: number } | undefined
  if (shared && now - shared.beat < HOST_GONE) beats.set(shared.sessionId, shared.beat)
  for (const t of await tasks($)) {
    if (!t.host || t.host === me || beats.has(t.host) || ENDED.includes(t.state)) continue
    // A watch and a ready task go on under the live host (its merged check reaches the ready one).
    if (t.kind === 'watch' || t.state === 'ready') await save($, { ...t, host: me })
    else await stop($, t, 'its host session ended')
  }
}

/** Host: a small model writes the one-line status from a worker's recent tool calls. */
async function statusLine($: $, id: string, title: string, calls: string[]) {
  const m = await $.model.complete({
    model: 'haiku',
    prompt: `A coding agent works on: ${title.slice(0, 200)}\nIts last tool calls:\n${calls.join('\n')}\nSay in one line of at most 60 characters what it does now. Only the line.`,
  })
  const line = m.isAnswered ? m.text.trim().split('\n')[0]?.slice(0, 80) : undefined
  const cur = (await $.store.get(TASK + id)) as Task | undefined
  if (cur && !cur.stopped && line && line !== cur.status) await save($, { ...cur, status: line })
  await refresh($)
}

/** Host: claims the task, then starts its worker (a watch: its first check); a task another host claimed is left alone. A
 * step that throws or fails ends the task at once with its words. */
async function run($: $, id: string) {
  const t = (await $.store.get(TASK + id)) as Task | undefined
  if (!t || t.host || t.state !== (t.kind === 'watch' ? 'watching' : 'working')) return
  if (isCode(t)) {
    const harness = t.brief !== undefined
    const busy = (await tasks($)).filter(x => isCode(x) && x.host && x.state === 'working' && (x.brief !== undefined) === harness)
    if (busy.length >= SLOTS[harness ? 'harness' : 'owner']) return
  }
  const claimed = await $.clock.now()
  await save($, { ...t, host: await $.session.id(), claimed, ...(t.kind === 'watch' ? { next: claimed } : {}) })
  // The host's minute timer checks a watch: a check never runs inside the message that brought the task.
  if (t.kind === 'watch') return
  try {
    await startWorker($, t)
  } catch (err) {
    // The worktree and the branch stay on the task: a throw does not say whether they were made, and Discard clears both.
    await stop($, (await $.store.get(TASK + id)) as Task, String((err as Error)?.message ?? err).slice(0, SUMMARY_MAX))
  }
}

/** Host: a claimed task's worktree, seed and worker. */
async function startWorker($: $, t: Task) {
  const id = t.id
  // Before the first write in .kiss/: the worktree's, or the task folder's.
  await exclude($, t).catch(() => {})
  const main = t.repo ?? (await mainOf($, t.cwd))
  const dir = main ? `${main}/.kiss/mini/${id}` : await folder($, t)
  await save($, { ...((await $.store.get(TASK + id)) as Task), folder: dir })
  if (isCode(t)) {
    const made = await $.process.run(['git', '-C', t.cwd, 'worktree', 'add', '-b', t.branch!, t.worktree!, t.base!], { timeoutMs: 600_000 })
    // No worktree was made: nothing is left to Discard.
    if (made.exitCode !== 0) {
      const now = (await $.store.get(TASK + id)) as Task
      return stop($, { ...now, worktree: undefined, branch: undefined }, made.stderr.trim().slice(0, SUMMARY_MAX))
    }
    await save($, { ...((await $.store.get(TASK + id)) as Task), made: true })
  }
  const rules = `${$.plugin.root}/skills/kiss-mini/references/handoff.md`
  const b = brief(t, rules, dir, await seedFile($, t, dir))
  // The 90 minutes start at the spawn: a slow seed is the host's time, not the worker's. A stop meanwhile stands.
  const seeded = (await $.store.get(TASK + id)) as Task
  if (seeded.stopped || seeded.state !== 'working') return
  await save($, { ...seeded, claimed: await $.clock.now() })
  if (b.isCut) await $.fs.write(`${dir}/task.md`, b.whole)
  const r = await $.agent.spawn({
    subagentType: 'kiss:kiss-worker',
    prompt: b.text,
    description: `kiss-mini ${id}: ${t.title.slice(0, 80)}`,
    cwd: t.worktree ?? t.cwd,
  })
  // The worker's turn.start may have written the task meanwhile: build on the stored entry.
  const now = (await $.store.get(TASK + id)) as Task
  if (r.deny !== undefined) await stop($, now, r.deny)
  else if (r.agentId) await save($, { ...now, agentId: r.agentId })
}

/** Whether this session runs KISS installed (from a git or a folder marketplace), not from --plugin-dir: the host must load
 * it the same way, as each way has its own store. A folder marketplace's root is the folder itself, so the root alone
 * cannot tell; the installed list can. A cache root ends in its version, and a session keeps its version's root after an
 * update installs the next: the cache paths match without that last folder. */
// shortcut: a --plugin-dir of the very folder an enabled folder marketplace installs reads as installed; rare, upgrade if met.
async function installed($: $) {
  const up = (path: string) => path.replace(/\/[^/]+\/?$/, '')
  try {
    const r = await $.process.run(['claude', 'plugin', 'list', '--json'])
    const list = JSON.parse(r.stdout) as { enabled?: boolean; installPath?: string; readFromFolder?: string }[]
    return r.exitCode === 0 && list.some(p => p.enabled && ((p.installPath && up(p.installPath) === up($.plugin.root)) || p.readFromFolder === $.plugin.root))
  } catch {
    return false
  }
}

/** Sender: one message to the host (a task, an answer, a stop); a new host when none takes it. */
async function wake($: $, text: string) {
  const host = (await $.store.get(HOST)) as { sessionId: string; beat: number } | undefined
  // A host whose beat (every minute) is 3 minutes old is gone: no send to it.
  const live = host && (await $.clock.now()) - host.beat < HOST_GONE
  if (live && (await $.session.send({ to: { sessionId: host.sessionId }, text })).isDelivered) return 'sent'
  // No prompt: the host's own model never runs. Haiku in case the person attaches and types. The flag rides in
  // --settings: a session started from a background session does not get the caller's environment.
  const settings = JSON.stringify({ env: { KISS_MINI_HOST: '1' } })
  const dir = (await installed($)) ? [] : ['--plugin-dir', $.plugin.root]
  // The host outlives this session's folder (a run's worktree): it starts in the main checkout.
  const own = await $.session.cwd()
  const cwd = (await mainOf($, own)) ?? own
  const r = await $.process.run(['claude', '--bg', '--name', HOST_NAME, '--model', 'haiku', ...dir, '--settings', settings], { cwd })
  return r.exitCode === 0 ? 'started a new host' : `${NO_HOST}: ${`${r.stderr}\n${r.stdout}`.trim().replace(/\s*\n\s*/g, ' · ').slice(0, 300)}`
}

/** The reply to a new task: what started it, or "failed: could not start a host: <reason>" (the task is failed). */
async function reply($: $, t: Task, ok: (how: string) => string) {
  const how = await started($, t)
  return how.startsWith(NO_HOST) ? `failed: ${how} (kiss-mini task ${t.id})` : ok(how)
}

/** A task no host can take ends failed with the reason. */
async function started($: $, t: Task) {
  const how = await wake($, `KISS-MINI task ${t.id}`).catch((err: Error) => `${NO_HOST}: ${err.message}`)
  if (how.startsWith(NO_HOST)) {
    await save($, { ...((await $.store.get(TASK + t.id)) as Task), state: 'failed', report: how, finished: await $.clock.now() })
    await refresh($)
  }
  return how
}

const DELIVERY: [Delivery, string][] = [['merge', 'Merge into the base'], ['push', 'Push'], ['pr', 'Draft PR'], ['discard', 'Discard']]

/** Whether a code task still holds something to discard: its worktree, or a branch no delivery used. */
const holds = (t: Task) => !!t.worktree || (t.state !== 'done' && !!t.branch)

/** Whether the pane offers this delivery: Discard for any code task that still holds a worktree or a branch, the others when
 * an owner's task is ready with its worktree (the harness merges its own tasks). */
const offers = (t: Task, how: Delivery) =>
  isCode(t) && !t.busy && (how === 'discard' ? holds(t) && t.state !== 'working' : t.state === 'ready' && t.brief === undefined && !!t.worktree)

/** Owner only: called from a press in the pane, never from a message or a tool. Nothing else merges, pushes or opens a PR. */
// Presses in this session that are under way: the store's claim covers other sessions, this covers the read before it.
const pressed = new Set<string>()

async function deliver($: $, id: string, how: Delivery) {
  if (pressed.has(id)) return
  pressed.add(id)
  try {
    await deliverOnce($, id, how)
  } finally {
    pressed.delete(id)
  }
}

/** sh: a folder still holds a repository when its git entry resolves: a .git folder, or a .git file whose gitdir line names
 * a path that exists (a relative one read from the folder). */
const GIT_ENTRY = 'cd "$1" && { test -d .git || test -e "$(sed -n "s/^gitdir: //p" .git)"; }'

/** The main checkout a mini worktree's path `<main>/.kiss/worktrees/mini-<id>` names. */
const named = (t: Task) => /^(.+)\/\.kiss\/worktrees\/mini-[^/]+$/.exec(t.worktree ?? '')?.[1]

/** A code task's own repository (run 15 D1): the main checkout of the first folder git answers in, of its saved repository,
 * its worktree, the main checkout its worktree path names, its sender's folder; undefined when every one is gone. */
async function repoOf($: $, t: Task) {
  for (const dir of [t.repo, t.worktree, named(t), t.cwd]) {
    const main = dir && (await mainOf($, dir))
    if (main) return main
  }
}

async function deliverOnce($: $, id: string, how: Delivery) {
  const t = (await $.store.get(TASK + id)) as Task | undefined
  if (!t || !offers(t, how) || !t.branch) return
  await save($, { ...t, busy: how })
  // What a failure leaves in the ledger: the task as it was, with what this press already did.
  let left = t
  const failed = async (words: string) => {
    await save($, left)
    await refresh($)
    $.ui.toast(`kiss-mini ${id}: ${how} failed: ${words.trim().replace(/\s*\n\s*/g, ' · ').slice(0, 400)}`)
  }
  try {
    const run = (cwd: string, ...args: string[]) => $.process.run(['git', '-C', cwd, ...args], { timeoutMs: 120_000 })
    // Discard runs in the task's own repository, kept on the task, so a press after an interrupt finds it with both
    // folders gone.
    if (how === 'discard') {
      const repo = await repoOf($, t)
      if (!repo) {
        // A checkout that still exists holds a repository git could not answer in (a failure, a timeout): not gone.
        for (const dir of [t.repo, t.worktree, named(t), t.cwd]) {
          // Only a folder whose git entry resolves (a main checkout's .git folder, a live worktree's .git file) holds a repository.
          if (!dir || (await $.process.run(['sh', '-c', GIT_ENTRY, 'sh', dir], { timeoutMs: 120_000 })).exitCode !== 0) continue
          const r = await run(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir')
          return failed(r.stderr || r.stdout || `git cannot answer in ${dir}`)
        }
        // D3: no repository is left, so neither is its worktree or branch: the task ends, and the toast says why.
        const { pr, diff, tests, ...rest } = t
        await save($, { ...rest, worktree: undefined, state: 'done', delivered: how, deliveredAt: await $.clock.now() })
        await refresh($)
        $.ui.toast(`kiss-mini ${id}: discarded; its repository ${t.repo ?? named(t) ?? t.cwd} is gone, so nothing was left to remove`)
        return
      }
      left = { ...t, repo }
      await save($, { ...left, busy: how })
    }
    const git = (...args: string[]) => run(how === 'discard' ? left.repo! : t.cwd, ...args)
    let r = { exitCode: 0, stdout: '', stderr: '' }
    let pushed = false
    if (how === 'merge') {
      const head = await git('rev-parse', '--abbrev-ref', 'HEAD')
      const merging = (await git('rev-parse', '-q', '--verify', 'MERGE_HEAD')).exitCode === 0
      const unmerged = (await git('diff', '--name-only', '--diff-filter=U')).stdout.trim()
      // A sender's folder that is gone (or holds no repository): git's own words name it.
      if (head.exitCode !== 0) r = head
      else if (head.stdout.trim() !== t.base) r = { exitCode: 1, stdout: '', stderr: `check out ${t.base} in ${t.cwd} first` }
      else if (merging || unmerged) r = { exitCode: 1, stdout: '', stderr: `a merge is under way in ${t.cwd}: finish or abort it first` }
      // No merge was under way before this one, so a MERGE_HEAD now is this press's own.
      else if ((r = await git('merge', '--no-edit', t.branch)).exitCode !== 0 && (await git('rev-parse', '-q', '--verify', 'MERGE_HEAD')).exitCode === 0) {
        await git('merge', '--abort')
      }
    } else if (how !== 'discard') {
      r = await git('push', '-u', 'origin', t.branch)
      pushed = r.exitCode === 0
      if (pushed && how === 'pr') {
        r = await $.process.run(['gh', 'pr', 'create', '--draft', '--base', t.base!, '--head', t.branch, '--title', t.title, '--body', t.pr ?? t.report ?? ''], { cwd: t.cwd, timeoutMs: 120_000 })
      }
    }
    if (r.exitCode !== 0) return failed(`${how === 'pr' && pushed ? 'pushed; draft PR failed: ' : ''}${[r.stdout, r.stderr].map(x => x.trim()).filter(Boolean).join('\n')}`)
    // A discard's worktree goes, whatever it holds; a delivered branch's goes only when nothing in it is lost.
    const held = t.worktree && how !== 'discard' ? await heldBy($, t.cwd, t.worktree) : 'clean'
    if (held === 'uncommitted' || held === 'unknown') $.ui.toast(`kiss-mini ${id}: ${how} done; ${keptWords(held, t.worktree!)}`)
    else if (held === 'gone') left = { ...left, worktree: undefined }
    else if (t.worktree) {
      // A worktree git no longer lists (its folder deleted, then pruned) is gone too; only a list that worked says so.
      const removed = await git('worktree', 'remove', '--force', t.worktree)
      const list = removed.exitCode === 0 ? removed : await git('worktree', 'list', '--porcelain')
      const listed = lists(list.stdout, t.worktree)
      if (removed.exitCode === 0 || (list.exitCode === 0 && !listed)) left = { ...left, worktree: undefined }
      else if (how === 'discard') return failed(list.exitCode === 0 ? `worktree kept at ${t.worktree}: ${removed.stderr}` : list.stderr || list.stdout)
      else $.ui.toast(`kiss-mini ${id}: worktree kept at ${t.worktree}: ${removed.stderr.trim().replace(/\s*\n\s*/g, ' · ').slice(0, 200)}`)
    }
    if (how === 'discard') {
      const deleted = await git('branch', '-D', t.branch)
      // A branch an interrupted press already deleted is gone too; only a list that worked says so.
      const list = deleted.exitCode === 0 ? deleted : await git('branch', '--list', t.branch)
      if (deleted.exitCode !== 0 && !branchDeleted(list)) return failed(deleted.stderr || deleted.stdout)
    }
    const { pr, diff, tests, ...rest } = left
    await save($, { ...rest, state: 'done', delivered: how, deliveredAt: await $.clock.now() })
    await refresh($)
  } catch (err) {
    await failed(String(err))
  }
}

/** Host: the shared key (for `wake`) and this session's own beat; false, with both removed, once its own folder is gone. */
async function beat($: $) {
  const me = await $.session.id()
  // A run with no cwd starts in this session's folder: it rejects when that folder is deleted, and so would the host's work.
  if (!(await $.process.run(['true']).catch(() => undefined))) {
    await $.store.delete(BEAT + me)
    if (((await $.store.get(HOST)) as { sessionId: string } | undefined)?.sessionId === me) await $.store.delete(HOST)
    return false
  }
  const b = { sessionId: me, beat: await $.clock.now() }
  await $.store.set(HOST, b)
  await $.store.set(BEAT + me, b)
  return true
}

async function newId($: $) {
  const d = new Date(await $.clock.now()).toISOString()
  const base = `${d.slice(5, 7)}${d.slice(8, 10)}-${d.slice(11, 13)}${d.slice(14, 16)}${d.slice(17, 19)}`
  let id = base
  for (let n = 2; await $.store.get(TASK + id); n++) id = `${base}-${n}`
  return id
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'handoff',
      description:
        'kiss-mini: hand a side task (outside the current tickets) to a background worker. kind: code, bug, question, or watch (with target); ' +
        'brief: in the format of skills/kiss-mini/references/handoff.md, at most 1,500 characters. ' +
        'With the mod, the brief holds only the lines from `Summary:` on: the mod writes the task-id, Kind, Checkout, Task folder, Return and Rules lines itself. ' +
        'base: the branch a code ' +
        'or bug task starts from (the harness branch); return: true sends the report back to this session as one message.',
      inputSchema: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['code', 'bug', 'question', 'watch'] },
          target: { type: 'string', description: 'watch only: pr <n>, run <id>, or a test command' },
          title: { type: 'string' },
          brief: { type: 'string', maxLength: BRIEF_MAX },
          base: { type: 'string' },
          return: { type: 'boolean' },
        },
        required: ['kind', 'title', 'brief'],
      },
      isDeferred: false,
    })
    if (await isHost($)) {
      await $.tool.register({
        name: 'progress',
        description: 'kiss-mini workers: report your plan\'s step as you start it: step (1-based) of total steps.',
        inputSchema: { type: 'object', properties: { step: { type: 'number' }, total: { type: 'number' } }, required: ['step', 'total'] },
        isDeferred: false,
      })
      await beat($)
      await prune($)
      await orphans($)
      $.clock.every(60_000, async () => {
        if (!(await beat($))) return
        await prune($)
        await tick($)
      })
      for (const t of await tasks($)) if (!t.host) await run($, t.id)
    }
    $.clock.every(5_000, async () => {
      if (await isHost($)) await settle($)
      await refresh($)
    })
    await refresh($)
    return next(e)
  })

  // /kiss-mini is the skill's own command (kiss:kiss-mini): Claude Code refuses to register the name again, so the mod answers it.
  on('command.run', { command: 'kiss:kiss-mini' }, async ($, e) => {
    // --now: the owner orders the task outright, and the worker skips the three checks.
    const all = e.args.trim().split(/\s+/).filter(Boolean)
    const now = all.includes('--now')
    const [verb = '', ...rest] = all.filter(word => word !== '--now')
    if (verb === '') {
      await $.ui.open({ id: PANE, title: 'kiss-mini' })
      return { text: 'kiss-mini: pane opened.' }
    }
    if (e.args.trim() !== 'status') {
      const id = await newId($)
      const cwd = await $.session.cwd()
      const t: Task = { id, kind: 'question', title: rest.join(' '), sender: await $.session.id(), cwd, state: 'working', started: await $.clock.now(), key: crypto.randomUUID(), ...(now ? { now } : {}) }
      if (verb === 'stop') {
        const known = (await $.store.get(TASK + (rest[0] ?? ''))) as Task | undefined
        if (!known) return { text: `kiss-mini: no task ${rest[0] ?? ''}. /kiss-mini status lists them.` }
        return { text: `kiss-mini ${known.id}: stop asked (${await wake($, `KISS-MINI stop ${known.id} ${known.key}`)}).` }
      }
      if (verb === 'watch') {
        Object.assign(t, { kind: 'watch', state: 'watching', ...watchOf(rest) })
        if (!t.target) return { text: 'kiss-mini: watch pr <number|url>, watch run <id|url>, or watch <test command>.' }
      } else if (verb !== 'ask') {
        const words = [verb, ...rest]
        const at = words.indexOf('--base')
        const base = at >= 0 ? words.splice(at, 2)[1] : undefined
        const head = base ?? (await $.process.run(['git', '-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim()
        if (!head || head === 'HEAD') return { text: `kiss-mini: ${cwd} is on no branch (or in no repository): name one with --base <branch>.` }
        Object.assign(t, { kind: 'code', title: words.join(' '), base: head, branch: `mini/${id}`, ...(await worktreeOf($, cwd, id)) })
      }
      if (!t.title) return { text: 'kiss-mini: say what to do: /kiss-mini <task>, /kiss-mini ask <question>.' }
      await save($, t)
      await refresh($)
      return { text: await reply($, t, how => `kiss-mini ${id}: ${t.kind} started (${how}).`) }
    }
    const lines = (await tasks($)).map(t => `${t.id} ${t.kind} ${t.state}: ${t.title}${t.report ? ` - ${t.report}` : ''}`)
    return { text: lines.join('\n') || 'kiss-mini: no tasks.' }
    // A throw would let the skill run in the mod's place (a second task): answer the failure instead.
  }).catch(($, e, next) => ({ text: `kiss-mini: failed: ${next.error.message ?? next.error.kind}` }))

  // Any session: the hand-off tool records a task and wakes the host, as /kiss-mini does.
  on('tool.call', { tool: 'mcp__kiss__handoff' }, async ($, e) => {
    const a = e as unknown as { kind: Task['kind']; title: string; brief: string; base?: string; return?: boolean; target?: string }
    if (a.kind === 'watch') {
      const w = watchOf((a.target ?? '').trim().split(/\s+/).filter(Boolean))
      if (!w.target) return { result: 'kiss-mini: a watch needs a target: pr <n>, run <id>, or a test command.' }
      const id = await newId($)
      const t: Task = { id, kind: 'watch', title: a.title || w.target, ...w, return: a.return === true, sender: await $.session.id(), cwd: await $.session.cwd(), state: 'watching', started: await $.clock.now(), key: crypto.randomUUID() }
      await save($, t)
      await refresh($)
      return { result: await reply($, t, how => `kiss-mini task ${id} (watch) started (${how}).${t.return ? ' Its end comes back to this session as one message.' : ''}`) }
    }
    if (!['code', 'bug', 'question'].includes(a.kind) || !a.title || !a.brief) return { result: 'kiss-mini: kind (code, bug, question or watch), title and brief are needed.' }
    if (a.brief.length > BRIEF_MAX) return { result: `kiss-mini: the brief has ${a.brief.length} characters; at most ${BRIEF_MAX}.` }
    const id = await newId($)
    const cwd = await $.session.cwd()
    const t: Task = { id, kind: a.kind, title: a.title, brief: a.brief, return: a.return === true, sender: await $.session.id(), cwd, state: 'working', started: await $.clock.now(), key: crypto.randomUUID() }
    if (isCode(t)) {
      const base = a.base || (await $.process.run(['git', '-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim()
      if (!base || base === 'HEAD') return { result: `kiss-mini: ${cwd} is on no branch: give a base.` }
      Object.assign(t, { base, branch: `mini/${id}`, ...(await worktreeOf($, cwd, id)) })
    }
    await save($, t)
    await refresh($)
    return { result: await reply($, t, how => `kiss-mini task ${id} (${t.kind}) started (${how}).${t.return ? ' Its report comes back to this session as one message.' : ''}`) }
  })

  // Host: a worker's progress tool sets its step n of m.
  on('tool.call', { tool: 'mcp__kiss__progress' }, async ($, e) => {
    const a = e as unknown as { step: number; total: number; agentId?: string }
    const t = (await tasks($)).find(x => a.agentId !== undefined && x.agentId === a.agentId)
    if (t) await save($, { ...t, step: a.step, total: a.total })
    return { result: t ? `step ${a.step} of ${a.total} noted` : 'kiss-mini: no task runs in this loop.' }
  })

  // Host: each tool call of a worker is its last tool call; after a new one, at most every 30 s, a small model
  // writes the one-line status from the recent calls.
  // The permission event names no call, only its tool: the question is over when no call of that tool is open any more.
  const open = new Map<string, number>()
  on('tool.call', async ($, e, next) => {
    if (e.agentId === undefined || !(await isHost($))) return next(e)
    const t = (await tasks($)).find(x => x.agentId === e.agentId)
    if (t?.stopped) return { deny: `kiss-mini: this task was stopped (${t.report}). Make no more tool calls; end now.` }
    if (t && GITHUB_WRITES.test(String(e.tool))) return { deny: 'kiss-mini: only the owner\'s press in the /kiss-mini pane writes to GitHub. Commit on your branch and report.' }
    // Monitor's shell command would start in the host's folder, past the cd below and the worktree guard.
    if (t && isCode(t) && String(e.tool) === 'Monitor') return { deny: 'kiss-mini: a code worker runs shell commands only with Bash, in its worktree. Use Bash.' }
    // A question reads the owner's own working tree: it writes no file there, and its commands leave no caches.
    // shortcut: read-only by rule; only Edit, Write, NotebookEdit and git writes (the guard below) are denied and the
    // Python and pytest caches are off, so a Bash command (cargo test, pytest --cov, sed -i) can still write in the
    // checkout; upgrade: deny write verbs in Bash, or run the question in a copy of the working tree.
    if (t?.kind === 'question' && FILE_TOOLS.includes(String(e.tool))) {
      return { deny: 'kiss-mini: a question changes no file. Answer from what you read.' }
    }
    // D21: a worker's shell starts in the host's folder whatever the spawn's cwd, so each Bash command first goes to the
    // worker's own folder (a question: its checkout); the guard below judges the command as it then runs. D24: a command
    // the worker already started with the prefix stays as it is, as auto mode reviewed it.
    const prefix = t && String(e.tool) === 'Bash' ? bashPrefix(t) : undefined
    const command = String((e as { command?: string }).command ?? '')
    const key = `${e.agentId} ${String(e.tool)}`
    open.set(key, (open.get(key) ?? 0) + 1)
    const r = await next(prefix && !command.startsWith(prefix) ? { ...e, command: prefix + command } as typeof e : e).finally(async () => {
      const left = open.get(key)! - 1
      if (left) open.set(key, left)
      else open.delete(key)
      if (t && !left) await askEnded($, t.id, String(e.tool))
    })
    if (!t || String(e.tool) === 'mcp__kiss__progress') return r
    const call = `${String(e.tool)} ${argOf(e as unknown as Record<string, unknown>) ?? ''}`.trim().slice(0, 100)
    // The task may have changed while the tool ran (a stop, a timeout, an answer): build on the stored entry.
    const fresh = (await $.store.get(TASK + t.id)) as Task | undefined
    if (!fresh || fresh.stopped) return r
    const calls = [...(fresh.calls ?? []), call].slice(-5)
    const now = await $.clock.now()
    const due = now - (fresh.statusAt ?? 0) >= STATUS_EVERY
    await save($, { ...fresh, lastTool: call, calls, ...(due ? { statusAt: now } : {}) })
    // The status line does not hold up the worker's tool result.
    // Its failure (a session that ended meanwhile) costs only the line.
    if (due) void statusLine($, t.id, fresh.title, calls).catch(() => undefined)
    await refresh($)
    return r
  })

  // Host: a task message is taken in code, so the host's own model makes no turn for it.
  on('session.receive', async ($, e, next) => {
    const [, verb, id = '', key = '', text = ''] = /KISS-MINI (task|answer|stop) (\S+)(?: (\S+))?\n?([\s\S]*?)(?:<\/cross-session-message>|$)/.exec(e.text) ?? []
    if (!verb || !(await isHost($))) return next(e)
    const t = (await $.store.get(TASK + id)) as Task | undefined
    // An answer or a stop carries the task's key, which only the mod reads from the ledger: no model can write one.
    const owner = !!t?.key && key === t.key
    if (verb === 'task') {
      await run($, id)
      await refresh($)
    }
    else if (verb === 'stop' && owner && t && !ENDED.includes(t.state)) await stop($, t, 'stopped')
    else if (verb === 'answer' && owner && t?.agentId && t.state === 'waiting for you' && t.wait !== 'permission') {
      // The same worker takes the answer and goes on: a finished subagent is resumed with the message. The wait does
      // not count toward the 90 minutes.
      await save($, { ...t, state: 'working', notified: false, report: undefined, claimed: await $.clock.now() })
      await $.session.send({ to: { agentId: t.agentId }, text: `The owner answers your question: ${text.trim()}` })
      await refresh($)
    }
    return { consumed: `kiss-mini ${verb} ${id}` }
  })

  // Host: a worker's first turn names its task in its brief's first line; from then on its agentId does.
  on('turn.start', async ($, e, next) => {
    const id = e.agentId && (await isHost($)) ? /^# Mini task (\S+):/.exec(e.text)?.[1] : undefined
    const t = id && ((await $.store.get(TASK + id)) as Task | undefined)
    if (t) await save($, { ...t, agentId: e.agentId })
    return next(e)
  })

  // Host: a worker asks for a permission; its status stays `running`, so only this event tells.
  on('classic.PermissionRequest', async ($, e, next) => {
    if (e.agent_id && (await isHost($))) await asked($, e.agent_id, e.tool_name, (e.tool_input ?? {}) as Record<string, unknown>)
    return next(e)
  })

  // Host: a turn end with a State line is the worker's report; one with none waits for settle().
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined || !(await isHost($))) return next(e)
    const t = (await tasks($)).find(x => x.agentId === e.agentId)
    // An aborted turn with no answer is no report (its host stopped): orphans() ends the task.
    if (!t || (e.isAborted && !e.answer.trim())) return next(e)
    ends.delete(e.agentId)
    if (STATE.test(e.answer)) await report($, t, e.answer)
    else ends.set(e.agentId, e.answer)
    return next(e)
  })

  // Host: a code or bug worker's git writes and file writes stay in its worktree; its git reads may look outside. A
  // question has no worktree, so each git write is outside, in Bash and in Monitor's shell command. It
  // runs before the push guard, so a command that does both gets one deny that names both rules.
  // shortcut: symlinks are not followed; Bash writes other than git (sed -i, >), git run by a script, xargs or env -C,
  // and a git output path other than --output (format-patch -o) are not caught; a cd in eval text does not carry to
  // the commands after it, and one in a subshell does; upgrade: run the worker in a sandbox that allows writes only in
  // its worktree.
  on('tool.call', { tool: ['Bash', 'Monitor', 'Edit', 'Write', 'NotebookEdit'] }, async ($, e, next) => {
    const a = e as unknown as Record<string, unknown>
    if (e.agentId === undefined || !(await isHost($))) return next(e)
    const t = (await tasks($)).find(x => x.agentId === e.agentId)
    if (t?.kind === 'question' && gitOutside(String(a.command ?? ''), undefined, undefined)) return { deny: `kiss-mini: ${QUESTION_GIT}. Answer from what you read.` }
    if (!t || !isCode(t) || !writesOutside(a, t.worktree)) return next(e)
    const alsoDelivers = String(e.tool) === 'Bash' && delivers(String(a.command))
    return { deny: `${ONLY_WORKTREE}${alsoDelivers ? ", and only the owner's press in the /kiss-mini pane pushes, merges or opens a pull request" : ''}. Commit on your branch and report.` }
  }).catch(($, e, next) =>
    next.called || e.agentId === undefined || !writesOutside(e as unknown as Record<string, unknown>)
      ? next(e)
      : { deny: `${ONLY_WORKTREE}; its guard failed, so it denies every git write and file write of a subagent.` },
  )

  // Host: D8 holds in code, not only in the brief: a worker may not push, merge or open a pull request.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (e.agentId === undefined || !delivers(e.command) || !(await isHost($))) return next(e)
    if (!(await tasks($)).some(t => t.agentId === e.agentId)) return next(e)
    return { deny: 'kiss-mini: only the owner\'s press in the /kiss-mini pane pushes, merges or opens a pull request. Commit on your branch and report.' }
  }).catch(($, e, next) =>
    next.called || e.agentId === undefined || !delivers(e.command) ? next(e) : { deny: 'kiss-mini: its guard failed; no push, merge or pull request from a subagent.' },
  )

  // Host: its model stays idle; a worker's hand-back or any other prompt but the person's own is dropped.
  on('prompt.submit', async ($, e, next) =>
    (await isHost($)) && e.origin.kind !== 'composer' ? { drop: 'kiss-mini host: handled in code' } : next(e),
  )

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    // Mobile draws no Input: there the owner answers from another surface.
    const Input = e.surface === 'mobile' ? undefined : ($.ui.resolve(e) as { Input?: any }).Input
    const all = await read($, ledger)
    const ended = all.filter(t => ENDED.includes(t.state)).sort((a, b) => (b.deliveredAt ?? b.finished ?? 0) - (a.deliveredAt ?? a.finished ?? 0))
    // An ended task that still holds a worktree or a branch stays in view until its Discard.
    // Waiting for the owner first, then working, ready, watching; then the ended ones, newest first.
    const open = all.filter(t => !ENDED.includes(t.state)).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))
    const list = [...open, ...ended.filter((t, i) => i < SHOW_ENDED || holds(t))]
    const now = await $.clock.now()
    const age = (t: Task) => {
      const s = Math.round(((t.finished ?? now) - t.started) / 1000)
      return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`
    }
    return (
      <Box flexDirection="column">
        {list.length === 0 && <Text dimColor>No kiss-mini tasks.</Text>}
        {list.map(t => (
          <Box flexDirection="column" key={t.id}>
            <Text>{`${t.id} ${t.kind} ${t.state}: ${t.title}${t.step ? ` · step ${t.step} of ${t.total}` : ''} · ${age(t)}`}</Text>
            {t.report && <Text dimColor>{t.report}</Text>}
            {ENDED.includes(t.state) && t.log && <Text dimColor>full text: {t.log}</Text>}
            {t.state === 'working' && !t.host && <Text dimColor>waits for a slot</Text>}
            {!t.report && t.status && <Text dimColor>{t.status}</Text>}
            {t.state === 'working' && t.lastTool && <Text dimColor>{t.lastTool}</Text>}
            {t.state === 'waiting for you' && t.wait === 'permission' && (
              <Text color="warning">waits for a permission in the host session: claude attach {(t.host ?? '').slice(0, 8)}</Text>
            )}
            {t.state === 'waiting for you' && t.wait !== 'permission' && !t.agentId && (
              <Text color="warning">this worker is not linked to its task: answer through the session that sent it, or Discard</Text>
            )}
            {Input && t.state === 'waiting for you' && t.wait !== 'permission' && t.agentId && (
              <Input key={`answer-${t.id}`} placeholder="your answer" submitLabel="Send" onSubmit={(text: string) => void wake($, `KISS-MINI answer ${t.id} ${t.key}\n${text}`)} />
            )}
            {t.state === 'ready' && isCode(t) && <Text>{t.branch} from {t.base}: {t.diff}</Text>}
            {t.state === 'ready' && isCode(t) && <Text>tests: {t.tests}</Text>}
            {DELIVERY.some(([how]) => offers(t, how)) && (
              <Box flexDirection="row" gap={1}>
                {DELIVERY.filter(([how]) => offers(t, how)).map(([how, label]) => (
                  <Button key={`${how}-${t.id}`} label={label} onPress={() => deliver($, t.id, how)} />
                ))}
              </Box>
            )}
          </Box>
        ))}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, ledger)
    // A task no host has taken yet waits for a slot: it is counted apart from the working ones.
    const queued = list.filter(t => t.state === 'working' && !t.host).length
    const counts = [
      ...ORDER.map(s => [s as string, list.filter(t => t.state === s && (s !== 'working' || t.host)).length] as const),
      ['waiting for a slot', queued] as const,
    ].filter(([, n]) => n > 0)
    if (counts.length === 0) return next(e)
    // Other mods share this slot: theirs is drawn below the counts.
    const below = await next(e).catch(() => undefined)
    const { Box, Button, Text } = $.ui.resolve(e)
    const open = () => $.ui.open({ id: PANE, title: 'kiss-mini' })
    const mine = (
      <Button key="mini-open" plain onPress={open}>
        <Text>kiss-mini: {counts.map(([s, n]) => `${n} ${s}`).join(' · ')}</Text>
      </Button>
    )
    return below ? <Box flexDirection="column">{mine}{below}</Box> : mine
  })
}
