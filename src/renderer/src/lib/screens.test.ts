import { describe, expect, it } from 'vitest'
import { addTab, focusedTerm, initialLayout, paneCount, paneOfTerm, splitPane } from './panes'
import { rehome } from './screens'

const withTabs = (...ids: string[]) => ids.reduce((l, id) => addTab(l, id), initialLayout())

describe('rehome', () => {
  it('moves a tab to its screen and keeps what that screen was focused on', () => {
    const out = rehome({ '': withTabs('a', 'b'), w: withTabs('c') }, (id) => (id === 'a' ? '' : 'w'))
    expect(paneOfTerm(out[''], 'b')).toBeUndefined()
    expect(paneOfTerm(out.w, 'b')).toBeDefined()
    expect(focusedTerm(out.w)).toBe('c')
    expect(focusedTerm(out[''])).toBe('a')
  })
  it('creates a missing screen and collapses the pane left empty', () => {
    const split = splitPane(withTabs('a'), 'p1', 'row')!
    const out = rehome({ '': addTab(split.layout, 'b', split.paneId) }, (id) => (id === 'b' ? 'w' : ''))
    expect(paneCount(out[''])).toBe(1)
    expect(focusedTerm(out.w)).toBe('b')
  })
  it('changes nothing when every tab is at home', () => {
    const screens = { '': withTabs('a') }
    expect(rehome(screens, () => '')).toEqual(screens)
  })
})
