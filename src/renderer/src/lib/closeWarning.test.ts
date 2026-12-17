import { describe, expect, it } from 'vitest'
import { closeWarning } from './closeWarning'

const claude = { kind: 'claude', title: 'auth' }
const shell = { kind: 'shell', title: 'zsh' }
const dev = [{ pid: 1, command: 'node', port: 3000 }]

describe('closeWarning', () => {
  it('closes at once when nothing is at stake', () => {
    expect(closeWarning(claude, 'idle', [])).toBeNull()
    expect(closeWarning(shell, 'working', [])).toBeNull()
  })
  it('asks for a busy Claude session', () => {
    expect(closeWarning(claude, 'working', [])).toContain('"auth" looks working')
    expect(closeWarning(claude, 'needs-input', [])).toContain('needs input')
  })
  it('names the servers running in the worktree, for Claude and shell tabs', () => {
    expect(closeWarning(claude, 'idle', dev)).toContain(':3000 node')
    expect(closeWarning(shell, 'idle', [...dev, { pid: 2, command: 'vite', port: 5173 }])).toContain('2 servers are running')
  })
  it('combines both reasons in one question', () => {
    const w = closeWarning(claude, 'working', dev)!
    expect(w).toContain('looks working')
    expect(w).toContain('A server is running')
    expect(w.endsWith('Close the tab?')).toBe(true)
  })
  it('never asks for an exited tab or a pane without a process', () => {
    expect(closeWarning(claude, 'exited', dev)).toBeNull()
    expect(closeWarning({ kind: 'diff', title: 'Changes' }, undefined, dev)).toBeNull()
  })
})
