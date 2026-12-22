// kiss-mini: the host's start, the pane's presses and the worker guard.
import { expect } from 'claude-code/testing'
import { BAND, ID, world, status, CACHED, ROOT, hostStart, PANE, WT, ready, git, ONLY, worker, call, discard, tools, working, asks, started, other, removes, test } from './world'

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
