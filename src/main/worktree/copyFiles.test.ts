import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copiesLocalFiles, DEFAULT_COPY_PATHS } from '../../shared/copyPaths'
import { copyIntoWorktree } from './copyFiles'

let root: string, a: string, b: string
const put = (base: string, rel: string, content = 'x') => {
  const p = join(base, rel)
  mkdirSync(join(p, '..'), { recursive: true })
  writeFileSync(p, content)
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'wt-copy-'))
  a = join(root, 'main')
  b = join(root, 'wt')
  mkdirSync(a)
  mkdirSync(b)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('copyIntoWorktree', () => {
  it('copies .env* files and plain folders recursively', () => {
    put(a, '.env', 'A=1')
    put(a, '.env.local', 'B=2')
    put(a, 'notes.txt')
    put(a, '.claude/settings.local.json', '{}')
    put(a, '.claude/agents/x.md', 'agent')
    put(a, '.agents/skill/SKILL.md', 'skill')
    const r = copyIntoWorktree(a, b, ['.env*', '.claude', '.agents'])
    expect(r.copied.sort()).toEqual(['.agents/skill/SKILL.md', '.claude/agents/x.md', '.claude/settings.local.json', '.env', '.env.local'])
    expect(readFileSync(join(b, '.claude/agents/x.md'), 'utf8')).toBe('agent')
    expect(existsSync(join(b, 'notes.txt'))).toBe(false)
    expect(r.count).toBe(5)
  })
  it('never overwrites what is already in the worktree (e.g. tracked files git checked out)', () => {
    put(a, '.claude/commands/tracked.md', 'NEW')
    put(a, '.claude/settings.local.json', 'LOCAL')
    put(b, '.claude/commands/tracked.md', 'KEEP')
    const r = copyIntoWorktree(a, b, ['.claude'])
    expect(readFileSync(join(b, '.claude/commands/tracked.md'), 'utf8')).toBe('KEEP')
    expect(readFileSync(join(b, '.claude/settings.local.json'), 'utf8')).toBe('LOCAL')
    expect(r.copied).toEqual(['.claude/settings.local.json'])
    expect(r.skipped).toBe(1)
  })
  it('does not follow or copy symlinks (file or folder) in the source', () => {
    put(root, 'secret/key', 'S')
    symlinkSync(join(root, 'secret'), join(a, '.agents'))
    symlinkSync(join(root, 'secret/key'), join(a, '.env'))
    const r = copyIntoWorktree(a, b, ['.env*', '.agents'])
    expect(r.copied).toEqual([])
    expect(existsSync(join(b, '.agents'))).toBe(false)
    expect(existsSync(join(b, '.env'))).toBe(false)
    expect(r.skipped).toBe(2)
  })
  it('does not write through a symlinked folder in the destination', () => {
    put(a, '.claude/settings.local.json', 'x')
    mkdirSync(join(root, 'elsewhere'))
    symlinkSync(join(root, 'elsewhere'), join(b, '.claude'))
    const r = copyIntoWorktree(a, b, ['.claude'])
    expect(existsSync(join(root, 'elsewhere/settings.local.json'))).toBe(false)
    expect(r.copied).toEqual([])
  })
  it('refuses a source folder that is a symlink on the way to a nested path', () => {
    put(root, 'outside/f.txt', 'x')
    symlinkSync(join(root, 'outside'), join(a, 'cfg'))
    expect(copyIntoWorktree(a, b, ['cfg/f.txt']).copied).toEqual([])
  })
  it('skips .git and node_modules inside copied folders', () => {
    put(a, 'tools/.git/HEAD')
    put(a, 'tools/node_modules/p/index.js')
    put(a, 'tools/run.sh')
    expect(copyIntoWorktree(a, b, ['tools']).copied).toEqual(['tools/run.sh'])
  })
  it('missing entries are quietly ignored; same folder and bad patterns are refused', () => {
    expect(copyIntoWorktree(a, b, ['.agents', 'nope/file']).count).toBe(0)
    expect(() => copyIntoWorktree(a, a, ['.env*'])).toThrow()
    expect(() => copyIntoWorktree(a, b, ['../x'])).toThrow()
    expect(() => copyIntoWorktree(a, b, ['/etc'])).toThrow()
  })
  it('stops at the file limit and says so (tiny limits: do not flood the temp dir with thousands of files)', () => {
    for (let i = 0; i < 10; i++) put(a, `big/f${i}.txt`)
    const r = copyIntoWorktree(a, b, ['big'], { files: 3, bytes: 1024 })
    expect(r.count).toBe(3)
    expect(r.truncated).toBe(true)
  })
  it('stops at the size limit', () => {
    put(a, 'big/a.bin', 'x'.repeat(600))
    put(a, 'big/b.bin', 'x'.repeat(600))
    const r = copyIntoWorktree(a, b, ['big'], { files: 100, bytes: 1000 })
    expect(r.copied).toEqual(['big/a.bin'])
    expect(r.truncated).toBe(true)
  })
})

describe('default copy list', () => {
  it('brings env files, skills and local instructions, but not Claude Code worktrees', () => {
    put(a, '.env')
    put(a, '.claude/skills/review/SKILL.md')
    put(a, '.claude/settings.local.json')
    put(a, '.claude/worktrees/other/src/big.ts')
    put(a, '.agents/skills/x/SKILL.md')
    put(a, 'CLAUDE.local.md')
    expect(copyIntoWorktree(a, b, DEFAULT_COPY_PATHS).copied.sort()).toEqual(['.agents/skills/x/SKILL.md', '.claude/settings.local.json', '.claude/skills/review/SKILL.md', '.env', 'CLAUDE.local.md'])
    expect(existsSync(join(b, '.claude/worktrees'))).toBe(false)
  })
  it('is on until the user turns it off', () => {
    expect([copiesLocalFiles({}), copiesLocalFiles({ copyEnv: true }), copiesLocalFiles({ copyEnv: false })]).toEqual([true, true, false])
  })
})
