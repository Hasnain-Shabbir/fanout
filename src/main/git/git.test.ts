import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  MAX_DIFF_FILES,
  buildDiffFiles,
  diffSummary,
  fileDiff,
  parseNameStatus,
  parseNumstat,
  parseCopyCandidates,
  addWorktree,
  initRepoWithCommit,
  isPathIgnored,
  branchInfo,
  listWorktrees,
  parseStatusV2,
  parseWorktrees,
  repoStatuses,
  worktreeStatus,
  removeWorktree,
  repoToplevel,
  validateWorktreeName
} from './git'

const sh = (args: string[], cwd: string) => execFileSync('git', args, { cwd, encoding: 'utf8' })

let root: string
let repo: string

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'wt-claude-test-')))
  repo = join(root, 'app')
  mkdirSync(repo)
  sh(['init', '-b', 'main'], repo)
  sh(['config', 'user.email', 't@example.com'], repo)
  sh(['config', 'user.name', 'Test'], repo)
  writeFileSync(join(repo, 'a.txt'), 'hi')
  sh(['add', '.'], repo)
  sh(['commit', '-m', 'init'], repo)
})
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('parseWorktrees', () => {
  it('parses porcelain output, marking the first as main', () => {
    const text =
      'worktree /r/app\nHEAD aaa\nbranch refs/heads/main\n\n' +
      'worktree /r/app-worktrees/x\nHEAD bbb\nbranch refs/heads/feat/x\n\n' +
      'worktree /r/app-worktrees/d\nHEAD ccc\ndetached\nlocked\n'
    const wts = parseWorktrees(text)
    expect(wts).toHaveLength(3)
    expect(wts[0]).toMatchObject({ path: '/r/app', branch: 'main', isMain: true })
    expect(wts[1]).toMatchObject({ branch: 'feat/x', isMain: false })
    expect(wts[2]).toMatchObject({ branch: null, detached: true, locked: true })
  })
})

describe('git wrapper (real repo)', () => {
  it('finds repo toplevel and rejects non-repos', async () => {
    expect(await repoToplevel(repo)).toBe(repo)
    await expect(repoToplevel(root)).rejects.toThrow()
  })

  it('reports branch info with default branch', async () => {
    const info = await branchInfo(repo)
    expect(info.current).toBe('main')
    expect(info.defaultBranch).toBe('main')
    expect(info.branches).toContain('main')
  })

  it('creates a worktree on a new branch in the sibling folder', async () => {
    const path = await addWorktree({ repoPath: repo, name: 'auth', branch: 'auth', base: 'main', useExistingBranch: false })
    expect(path).toBe(join(root, 'app-worktrees', 'auth'))
    expect(existsSync(path)).toBe(true)
    const wts = await listWorktrees(repo)
    expect(wts.map((w) => w.branch)).toEqual(['main', 'auth'])
    expect(wts[0].isMain).toBe(true)
  })

  it('creates a worktree from an existing branch', async () => {
    sh(['branch', 'existing'], repo)
    const path = await addWorktree({ repoPath: repo, name: 'ex', branch: 'existing', base: 'main', useExistingBranch: true })
    expect((await listWorktrees(repo)).some((w) => w.path === path && w.branch === 'existing')).toBe(true)
  })

  it('does not execute shell metacharacters in names', async () => {
    await expect(addWorktree({ repoPath: repo, name: 'a;touch pwned', branch: 'x', base: 'main', useExistingBranch: false })).rejects.toThrow()
    await expect(addWorktree({ repoPath: repo, name: 'ok', branch: '--force', base: 'main', useExistingBranch: false })).rejects.toThrow()
    expect(existsSync(join(repo, 'pwned'))).toBe(false)
    expect(() => validateWorktreeName('../evil')).toThrow()
  })

  it('refuses dirty worktree removal without force, then removes with force', async () => {
    const path = join(root, 'app-worktrees', 'auth')
    writeFileSync(join(path, 'dirty.txt'), 'x')
    sh(['add', 'dirty.txt'], path)
    await expect(removeWorktree({ repoPath: repo, path, force: false, deleteBranch: false })).rejects.toThrow(/force|modified|untracked/i)
    expect(existsSync(path)).toBe(true)
    await removeWorktree({ repoPath: repo, path, force: true, deleteBranch: false })
    expect(existsSync(path)).toBe(false)
  })

  it('removes a clean worktree and deletes its merged branch on request', async () => {
    const path = join(root, 'app-worktrees', 'ex')
    const r = await removeWorktree({ repoPath: repo, path, force: false, deleteBranch: true })
    expect(r.branchWarning).toBeUndefined()
    expect((await branchInfo(repo)).branches).not.toContain('existing')
  })

  it('refuses to remove the main checkout or unknown paths', async () => {
    await expect(removeWorktree({ repoPath: repo, path: repo, force: true, deleteBranch: false })).rejects.toThrow(/main/)
    await expect(removeWorktree({ repoPath: repo, path: root, force: true, deleteBranch: false })).rejects.toThrow(/Not a worktree/)
  })
})

describe('parseStatusV2', () => {
  it('counts changed, renamed, unmerged and untracked entries; ignores headers and ignored files', () => {
    const text = [
      '# branch.oid abc',
      '# branch.head feat',
      '# branch.upstream origin/feat',
      '# branch.ab +2 -1',
      '1 .M N... 100644 100644 100644 a b a.txt',
      '2 R. N... 100644 100644 100644 a b R100 new.txt\told.txt',
      'u UU N... 100644 100644 100644 100644 a b c conflict.txt',
      '? untracked.txt',
      '! ignored.log',
      ''
    ].join('\n')
    expect(parseStatusV2(text)).toEqual({ dirty: 4, ahead: 2, behind: 1, upstream: 'origin/feat' })
  })
  it('handles no upstream and a clean tree', () => {
    expect(parseStatusV2('# branch.oid abc\n# branch.head main\n')).toEqual({ dirty: 0, ahead: 0, behind: 0, upstream: null })
  })
})

describe('worktreeStatus / repoStatuses (real repos)', () => {
  it('reports dirty count and ahead/behind against an upstream', async () => {
    const r2 = realpathSync(mkdtempSync(join(tmpdir(), 'wt-claude-status-')))
    try {
      const origin = join(r2, 'origin.git')
      sh(['init', '--bare', '-b', 'main', origin], r2)
      const a = join(r2, 'a')
      sh(['clone', origin, a], r2)
      sh(['config', 'user.email', 't@example.com'], a)
      sh(['config', 'user.name', 'Test'], a)
      writeFileSync(join(a, 'f.txt'), '1')
      sh(['add', '.'], a)
      sh(['commit', '-m', 'one'], a)
      sh(['push', '-u', 'origin', 'main'], a)
      expect(await worktreeStatus(a)).toEqual({ dirty: 0, ahead: 0, behind: 0, upstream: 'origin/main' })

      // ahead by 2, plus 1 modified and 1 untracked file
      for (const n of ['2', '3']) {
        writeFileSync(join(a, `c${n}.txt`), n)
        sh(['add', '.'], a)
        sh(['commit', '-m', n], a)
      }
      writeFileSync(join(a, 'f.txt'), 'changed')
      writeFileSync(join(a, 'new.txt'), 'x')
      expect(await worktreeStatus(a)).toEqual({ dirty: 2, ahead: 2, behind: 0, upstream: 'origin/main' })

      // behind by 1 via a second clone pushing
      const b = join(r2, 'b')
      sh(['clone', origin, b], r2)
      sh(['config', 'user.email', 't@example.com'], b)
      sh(['config', 'user.name', 'Test'], b)
      sh(['pull', '--rebase', 'origin', 'main'], b) // no-op, keeps b current
      writeFileSync(join(b, 'other.txt'), 'o')
      sh(['add', '.'], b)
      sh(['commit', '-m', 'other'], b)
      sh(['push', 'origin', 'HEAD:main'], b).toString()
      sh(['fetch', 'origin'], a)
      expect(await worktreeStatus(a)).toMatchObject({ ahead: 2, behind: 1 })

      // repoStatuses covers every worktree; a worktree on a new branch has no upstream
      const wtPath = await addWorktree({ repoPath: a, name: 'feat', branch: 'feat', base: 'main', useExistingBranch: false })
      const all = await repoStatuses(a)
      expect(Object.keys(all).sort()).toEqual([a, wtPath].sort())
      expect(all[wtPath]).toEqual({ dirty: 0, ahead: 0, behind: 0, upstream: null })
    } finally {
      rmSync(r2, { recursive: true, force: true })
    }
  })
})

describe('isPathIgnored', () => {
  it('true for an ignored path, false for a normal one, null outside a repository', async () => {
    writeFileSync(join(repo, '.gitignore'), '.claude/settings.local.json\n')
    expect(await isPathIgnored(repo, '.claude/settings.local.json')).toBe(true)
    expect(await isPathIgnored(repo, '.claude/other.json')).toBe(false)
    expect(await isPathIgnored(tmpdir(), 'x')).toBeNull()
  })
})

describe('parseCopyCandidates', () => {
  it('reports top-level names of untracked/ignored paths, folders flagged, noise removed', () => {
    const z = ['?? .claude/settings.local.json', '!! .env', '?? .agents/', '!! node_modules/', '!! dist/', '?? notes.txt', ' M src/app.ts', '!! .claude/cache/x', '?? .git/hooks/x'].join('\0') + '\0'
    expect(parseCopyCandidates(z)).toEqual([
      { name: '.agents', dir: true },
      { name: '.claude', dir: true },
      { name: '.env', dir: false },
      { name: 'notes.txt', dir: false }
    ])
  })
  it('empty output gives no candidates', () => {
    expect(parseCopyCandidates('')).toEqual([])
  })
})

describe('diff parsing', () => {
  it('name-status: statuses and renames', () => {
    expect(parseNameStatus(['M', 'a.txt', 'A', 'b.txt', 'D', 'c.txt', 'R100', 'old.ts', 'new.ts', 'T', 'l', ''].join('\0'))).toEqual([
      { path: 'a.txt', status: 'M' },
      { path: 'b.txt', status: 'A' },
      { path: 'c.txt', status: 'D' },
      { path: 'new.ts', oldPath: 'old.ts', status: 'R' },
      { path: 'l', status: 'T' }
    ])
  })
  it('numstat: counts, binary dashes, renames', () => {
    const m = parseNumstat(['3\t1\ta.txt', '-\t-\timg.png', '2\t0\t', 'old.ts', 'new.ts', ''].join('\0'))
    expect(m.get('a.txt')).toEqual({ added: 3, deleted: 1 })
    expect(m.get('img.png')).toEqual({ added: null, deleted: null })
    expect(m.get('new.ts')).toEqual({ added: 2, deleted: 0 })
  })
  it('buildDiffFiles merges, adds untracked, sorts and caps', () => {
    const r = buildDiffFiles([{ path: 'b', status: 'M' }], new Map([['b', { added: 1, deleted: 2 }]]), ['a', 'b'])
    expect(r.files.map((f) => [f.path, f.status, f.added])).toEqual([['a', 'U', null], ['b', 'M', 1]])
    const many = buildDiffFiles([], new Map(), Array.from({ length: MAX_DIFF_FILES + 5 }, (_, i) => `f${i}`))
    expect(many.files).toHaveLength(MAX_DIFF_FILES)
    expect(many.truncated).toBe(true)
  })
})

describe('diffSummary / fileDiff (real repos)', () => {
  let d: string
  let wt: string
  beforeAll(async () => {
    d = join(root, 'diffrepo')
    mkdirSync(d)
    sh(['init', '-b', 'main'], d)
    sh(['config', 'user.email', 't@example.com'], d)
    sh(['config', 'user.name', 'Test'], d)
    writeFileSync(join(d, 'keep.txt'), 'one\ntwo\nthree\n')
    writeFileSync(join(d, 'gone.txt'), 'bye\n')
    writeFileSync(join(d, 'old-name.txt'), 'a long enough file so rename detection is confident\nline 2\nline 3\nline 4\n')
    sh(['add', '.'], d)
    sh(['commit', '-m', 'init'], d)
    wt = await addWorktree({ repoPath: d, name: 'feat', branch: 'feat', base: 'main', useExistingBranch: false })
    // one committed change on the branch, plus uncommitted work
    writeFileSync(join(wt, 'committed.txt'), 'c\n')
    sh(['add', '.'], wt)
    sh(['commit', '-m', 'on branch'], wt)
    writeFileSync(join(wt, 'keep.txt'), 'one\nTWO\nthree\nfour\n')
    rmSync(join(wt, 'gone.txt'))
    sh(['mv', 'old-name.txt', 'new-name.txt'], wt)
    writeFileSync(join(wt, 'fresh.txt'), 'brand new\n')
    writeFileSync(join(wt, 'blob.bin'), Buffer.from([0, 1, 2, 3, 0, 255]))
  })

  it('changes mode lists uncommitted work: modified, deleted, renamed, untracked', async () => {
    const s = await diffSummary(wt, d, 'changes')
    const by = Object.fromEntries(s.files.map((f) => [f.path, f]))
    expect(by['keep.txt']).toMatchObject({ status: 'M', added: 2, deleted: 1 })
    expect(by['gone.txt']).toMatchObject({ status: 'D' })
    expect(by['new-name.txt']).toMatchObject({ status: 'R', oldPath: 'old-name.txt' })
    expect(by['fresh.txt']).toMatchObject({ status: 'U' })
    expect(by['blob.bin']).toMatchObject({ status: 'U' })
    expect(by['committed.txt']).toBeUndefined() // already committed: not an uncommitted change
    expect(s.baseLabel).toBeNull()
  })

  it('branch mode also includes what the branch committed, relative to the merge-base with main', async () => {
    const s = await diffSummary(wt, d, 'branch')
    expect(s.baseLabel).toBe('main')
    expect(s.files.find((f) => f.path === 'committed.txt')).toMatchObject({ status: 'A', added: 1 })
    expect(s.files.find((f) => f.path === 'keep.txt')).toBeTruthy()
  })

  it('fileDiff returns a unified patch for tracked, renamed, deleted and untracked files', async () => {
    const s = await diffSummary(wt, d, 'changes')
    const get = (p: string) => s.files.find((f) => f.path === p)!
    const keep = await fileDiff(wt, d, 'changes', get('keep.txt'))
    expect(keep.patch).toContain('-two')
    expect(keep.patch).toContain('+TWO')
    expect(keep.patch).toContain('+four')
    expect(keep.binary).toBe(false)
    expect((await fileDiff(wt, d, 'changes', get('gone.txt'))).patch).toContain('-bye')
    expect((await fileDiff(wt, d, 'changes', get('new-name.txt'))).patch).toMatch(/rename from old-name\.txt/)
    const fresh = await fileDiff(wt, d, 'changes', get('fresh.txt'))
    expect(fresh.patch).toContain('+brand new')
    expect(fresh.patch).toContain('new file mode')
    expect((await fileDiff(wt, d, 'changes', get('blob.bin'))).binary).toBe(true)
  })

  it('a file whose name starts with a dash is handled as a path, not an option', async () => {
    writeFileSync(join(wt, '-rf.txt'), 'x\n')
    const s = await diffSummary(wt, d, 'changes')
    const f = s.files.find((x) => x.path === '-rf.txt')!
    expect(f.status).toBe('U')
    expect((await fileDiff(wt, d, 'changes', f)).patch).toContain('+x')
  })

  it('a repo without commits diffs against the empty tree and a clean tree has no files', async () => {
    const e = join(root, 'emptyrepo')
    mkdirSync(e)
    sh(['init', '-b', 'main'], e)
    writeFileSync(join(e, 'a.txt'), 'x\n')
    sh(['add', 'a.txt'], e)
    const s = await diffSummary(e, e, 'changes')
    expect(s.files.map((f) => [f.path, f.status])).toEqual([['a.txt', 'A']])
    const c = join(root, 'cleanrepo')
    mkdirSync(c)
    sh(['init', '-b', 'main'], c)
    sh(['config', 'user.email', 't@example.com'], c)
    sh(['config', 'user.name', 'Test'], c)
    writeFileSync(join(c, 'a.txt'), 'x\n')
    sh(['add', '.'], c)
    sh(['commit', '-m', 'init'], c)
    expect((await diffSummary(c, c, 'changes')).files).toEqual([])
    expect((await diffSummary(c, c, 'branch')).files).toEqual([]) // on the default branch: nothing since the merge-base
  })
})

describe('initRepoWithCommit', () => {
  const ident = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
  it('creates a main branch with one empty commit and no files', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ginit-')))
    const saved = { ...process.env }
    Object.assign(process.env, ident)
    try {
      writeFileSync(join(dir, 'keep.txt'), 'x')
      await initRepoWithCommit(dir)
      expect(execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir }).toString().trim()).toBe('main')
      expect(execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: dir }).toString().trim()).toBe('1')
      expect(execFileSync('git', ['ls-tree', '-r', 'HEAD'], { cwd: dir }).toString().trim()).toBe('')
      expect(execFileSync('git', ['status', '--porcelain'], { cwd: dir }).toString()).toContain('?? keep.txt')
    } finally {
      process.env = saved
      rmSync(dir, { recursive: true, force: true })
    }
  })
  it('explains what to do when the commit cannot be made', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ginit-')))
    const saved = { ...process.env }
    Object.assign(process.env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', HOME: dir, EMAIL: '', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.useConfigOnly', GIT_CONFIG_VALUE_0: 'true' })
    for (const k of Object.keys(ident)) delete process.env[k]
    try {
      await expect(initRepoWithCommit(dir)).rejects.toThrow(/initial commit failed[\s\S]*user\.name/)
    } finally {
      process.env = saved
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
