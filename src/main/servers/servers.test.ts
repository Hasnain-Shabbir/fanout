import { describe, expect, it } from 'vitest'
import { attribute, parseCwds, parseListeners, parsePs } from './servers'

const LSOF = ['p100', 'cnode', 'f20', 'n*:3000', 'f21', 'n[::1]:3000', 'p200', 'cvite', 'f9', 'n127.0.0.1:5173', 'p300', 'cCode Helper', 'f3', 'n127.0.0.1:41000', 'p400', 'credis-server', 'n127.0.0.1:6379', ''].join('\n')

describe('parseListeners', () => {
  it('reads pid / command / port and merges IPv4+IPv6 twins', () => {
    expect(parseListeners(LSOF)).toEqual([
      { pid: 100, command: 'node', port: 3000 },
      { pid: 200, command: 'vite', port: 5173 },
      { pid: 300, command: 'Code Helper', port: 41000 },
      { pid: 400, command: 'redis-server', port: 6379 }
    ])
  })
  it('ignores garbage and empty output', () => {
    expect(parseListeners('')).toEqual([])
    expect(parseListeners('nfoo\nn*:99999\np1\ncx\nn*:0')).toEqual([])
  })
})

describe('parseCwds', () => {
  it('maps pid to working directory', () => {
    expect([...parseCwds('p100\nfcwd\nn/r/wt-a/apps/web\np200\nfcwd\nn/r/wt-b\n')]).toEqual([[100, '/r/wt-a/apps/web'], [200, '/r/wt-b']])
  })
})

describe('attribute', () => {
  const listeners = parseListeners(LSOF)
  it('puts a server in the worktree containing its cwd (subfolders count), drops outsiders and helper noise', () => {
    const cwds = new Map([[100, '/r/wt-a/apps/web'], [200, '/r/wt-b'], [300, '/r/wt-a'], [400, '/opt/redis']])
    expect(attribute(listeners, cwds, ['/r/main', '/r/wt-a', '/r/wt-b'])).toEqual({
      '/r/wt-a': [{ pid: 100, command: 'node', port: 3000 }],
      '/r/wt-b': [{ pid: 200, command: 'vite', port: 5173 }]
    })
  })
  it('does not confuse /r/wt with /r/wt-a (prefix on a path boundary only)', () => {
    expect(attribute(listeners, new Map([[100, '/r/wt-a']]), ['/r/wt'])).toEqual({})
  })
  it('longest worktree wins when one is nested inside another', () => {
    const r = attribute(listeners, new Map([[100, '/r/main/.worktrees/x/app']]), ['/r/main', '/r/main/.worktrees/x'])
    expect(Object.keys(r)).toEqual(['/r/main/.worktrees/x'])
  })
  it('matches through a symlinked/real path', () => {
    const r = attribute(listeners, new Map([[100, '/private/r/wt-a']]), ['/r/wt-a'], (p) => '/private' + p)
    expect(Object.keys(r)).toEqual(['/r/wt-a'])
  })
  it('sorts by port and ignores listeners whose cwd could not be read', () => {
    const l = [{ pid: 1, command: 'a', port: 9000 }, { pid: 2, command: 'b', port: 3000 }, { pid: 3, command: 'c', port: 1 }]
    const r = attribute(l, new Map([[1, '/w'], [2, '/w']]), ['/w'])
    expect(r['/w'].map((s) => s.port)).toEqual([3000, 9000])
  })
})

describe('parsePs', () => {
  it('reads pid, rss (KB to MB) and cpu, skipping junk lines', () => {
    expect(parsePs('  100 524288  12.5\nbad line\n  200  2048   0.0\n')).toEqual(
      new Map([[100, { memMb: 512, cpu: 12.5 }], [200, { memMb: 2, cpu: 0 }]])
    )
    expect(parsePs('').size).toBe(0)
  })
  it('attaches usage to the attributed server', () => {
    const l = parseListeners(LSOF).slice(0, 1)
    const out = attribute(l, new Map([[100, '/r/wt-a']]), ['/r/wt-a'], (p) => p, new Map([[100, { memMb: 300, cpu: 4 }]]))
    expect(out['/r/wt-a'][0]).toMatchObject({ pid: 100, memMb: 300, cpu: 4 })
  })
})
