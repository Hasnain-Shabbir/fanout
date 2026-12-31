import { describe, expect, it } from 'vitest'
import { EMPTY_CHAT } from '../../../shared/chat'
import { chatStatusOf, withChatStatus } from './chatStatus'

const term = { id: 'chat-1', projectId: 'p', worktreePath: '/w' }

describe('chat status', () => {
  it('ranks a pending request above a running turn', () => {
    expect(chatStatusOf(EMPTY_CHAT)).toBe('idle')
    expect(chatStatusOf({ ...EMPTY_CHAT, state: 'working' })).toBe('working')
    expect(chatStatusOf({ ...EMPTY_CHAT, state: 'working', requests: [{ id: 'r', toolName: 'Bash', summary: 'ls', always: undefined }] })).toBe('needs-input')
    expect(chatStatusOf({ ...EMPTY_CHAT, state: 'ended' })).toBe('exited')
  })

  it('merges into the tab and the worktree without lowering a more urgent status', () => {
    const snap = { pty: { t: 'working' as const }, worktree: { 'p::/w': 'working' as const } }
    expect(withChatStatus(snap, { 'chat-1': 'idle' }, [term]).worktree['p::/w']).toBe('working')
    const asking = withChatStatus(snap, { 'chat-1': 'needs-input' }, [term])
    expect(asking.pty['chat-1']).toBe('needs-input')
    expect(asking.worktree['p::/w']).toBe('needs-input')
  })

  it('ignores chats whose tab is closed', () => {
    const snap = { pty: {}, worktree: {} }
    expect(withChatStatus(snap, { 'chat-1': 'working' }, [])).toBe(snap)
  })
})
