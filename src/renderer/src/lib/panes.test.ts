import { describe, expect, it } from 'vitest'
import { MAX_PANES, activateTerm, addTab, closePane, collapseEmpty, computeLayout, equalize, focusedTerm, initialLayout, leaves, paneCount, paneOfTerm, neighborPane, newSwipe, ratioFromPointer, moveTab, removeTerm, replaceTerm, setRatio, splitPane, stepTab, swipeStep, tileGrid } from './panes'

const split = (l = initialLayout(), id = 'p1', dir: 'row' | 'col' = 'row') => splitPane(l, id, dir)!.layout

describe('pane tabs', () => {
  it('a new terminal becomes a tab of the focused pane and is shown', () => {
    let l = addTab(initialLayout(), 'a')
    l = addTab(l, 'b')
    expect(l.panes.p1).toEqual({ tabs: ['a', 'b'], active: 'b' })
    expect(focusedTerm(l)).toBe('b')
  })
  it('new sessions go to the focused pane, wherever it is (the "lands in another project" bug)', () => {
    let l = addTab(initialLayout(), 'a')
    l = split(l) // p2 focused
    l = addTab(l, 'b')
    l = activateTerm(l, 'a') // click a tab in p1: p1 focused
    l = addTab(l, 'c')
    expect(paneOfTerm(l, 'c')).toBe('p1')
    expect(paneOfTerm(l, 'b')).toBe('p2')
  })
  it('moves a tab between panes and picks a neighbour when the active one leaves', () => {
    let l = addTab(addTab(addTab(initialLayout(), 'a'), 'b'), 'c')
    l = split(l)
    l = addTab(l, 'b', 'p2')
    expect(l.panes.p1.tabs).toEqual(['a', 'c'])
    expect(l.panes.p1.active).toBe('c')
    expect(l.panes.p2).toEqual({ tabs: ['b'], active: 'b' })
    expect(l.focus).toBe('p2')
  })
  it('removing a terminal activates the next tab, then the previous one', () => {
    let l = addTab(addTab(addTab(initialLayout(), 'a'), 'b'), 'c')
    l = activateTerm(l, 'b')
    l = removeTerm(l, 'b')
    expect(l.panes.p1.active).toBe('c')
    l = removeTerm(l, 'c')
    expect(l.panes.p1.active).toBe('a')
    l = removeTerm(l, 'a')
    expect(l.panes.p1.active).toBeUndefined()
  })
  it('replaceTerm keeps the slot and the active state', () => {
    const l = replaceTerm(addTab(addTab(initialLayout(), 'a'), 'b'), 'b', 'b2')
    expect(l.panes.p1).toEqual({ tabs: ['a', 'b2'], active: 'b2' })
  })
  it('moves the last tab to the first place', () => {
    const l = moveTab(addTab(addTab(addTab(initialLayout(), 'a'), 'b'), 'c'), 'c', 'p1', 0)
    expect(l.panes.p1.tabs).toEqual(['c', 'a', 'b'])
    expect(l.panes.p1.active).toBe('c')
  })
  it('moves a tab right within its pane (the slot counts the tab itself)', () => {
    const l0 = addTab(addTab(addTab(initialLayout(), 'a'), 'b'), 'c')
    expect(moveTab(l0, 'a', 'p1', 2).panes.p1.tabs).toEqual(['b', 'a', 'c'])
    expect(moveTab(l0, 'a', 'p1', 3).panes.p1.tabs).toEqual(['b', 'c', 'a'])
    expect(moveTab(l0, 'b', 'p1', 1).panes.p1.tabs).toEqual(['a', 'b', 'c'])
  })
  it('moves a tab to a chosen slot of another pane and focuses it', () => {
    const s = splitPane(addTab(addTab(addTab(initialLayout(), 'a'), 'b'), 'c'), 'p1', 'row')!
    const l1 = addTab(s.layout, 'x', s.paneId)
    const l = moveTab(l1, 'c', s.paneId, 0)
    expect(l.panes[s.paneId].tabs).toEqual(['c', 'x'])
    expect(l.panes.p1.tabs).toEqual(['a', 'b'])
    expect(l.focus).toBe(s.paneId)
  })
  it('ignores an unknown tab or pane', () => {
    const l = addTab(initialLayout(), 'a')
    expect(moveTab(l, 'zz', 'p1', 0)).toBe(l)
    expect(moveTab(l, 'a', 'nope', 0)).toBe(l)
  })
})

describe('splitting and closing', () => {
  it('supports many tiles and stops at the limit', () => {
    let l = initialLayout()
    for (let i = 1; i < MAX_PANES; i++) l = splitPane(l, l.focus, i % 2 ? 'row' : 'col')!.layout
    expect(paneCount(l)).toBe(MAX_PANES)
    expect(splitPane(l, l.focus, 'row')).toBeNull()
  })
  it('closing a pane keeps its tabs in a neighbour and moves focus there', () => {
    let l = addTab(initialLayout(), 'a')
    l = split(l)
    l = addTab(l, 'b')
    l = closePane(l, 'p2')
    expect(leaves(l.tree)).toEqual(['p1'])
    expect(l.panes.p1.tabs).toEqual(['a', 'b'])
    expect(l.panes.p1.active).toBe('b')
    expect(l.focus).toBe('p1')
  })
  it('collapseEmpty drops emptied panes but keeps one', () => {
    let l = addTab(initialLayout(), 'a')
    l = split(l)
    l = addTab(l, 'b')
    l = collapseEmpty(removeTerm(l, 'b'))
    expect(leaves(l.tree)).toEqual(['p1'])
    expect(collapseEmpty(removeTerm(l, 'a')).tree).toEqual(l.tree)
  })
  it('never closes the last pane', () => {
    const l = initialLayout()
    expect(closePane(l, 'p1')).toBe(l)
  })
})

describe('geometry', () => {
  it('computes tiles that cover the area exactly', () => {
    let l = split(initialLayout(), 'p1', 'row') // p1 | p2
    l = split(l, 'p2', 'col') // p1 | (p2 / p3)
    const { rects, dividers } = computeLayout(l.tree)
    expect(rects.p1).toEqual({ x: 0, y: 0, w: 0.5, h: 1 })
    expect(rects.p2).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 })
    expect(rects.p3).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 })
    expect(dividers).toHaveLength(2)
    const area = Object.values(rects).reduce((s, r) => s + r.w * r.h, 0)
    expect(area).toBeCloseTo(1)
  })
  it('resizes through a divider, clamped so no pane vanishes', () => {
    let l = split()
    const d = computeLayout(l.tree).dividers[0]
    l = setRatio(l, d.id, 0.7)
    expect(computeLayout(l.tree).rects.p1.w).toBeCloseTo(0.7)
    l = setRatio(l, d.id, 0.001)
    expect(computeLayout(l.tree).rects.p1.w).toBeGreaterThan(0.1)
    expect(ratioFromPointer(d, 0.25, 0)).toBeCloseTo(0.25)
  })
  it('tileGrid makes an even grid: 4 panes -> 2x2, 5 panes cover the area', () => {
    let l = initialLayout()
    for (let i = 0; i < 3; i++) l = splitPane(l, 'p1', 'row')!.layout
    const g = tileGrid(l)
    const { rects } = computeLayout(g.tree)
    expect(Object.values(rects).every((r) => Math.abs(r.w - 0.5) < 1e-9 && Math.abs(r.h - 0.5) < 1e-9)).toBe(true)
    let l5 = initialLayout()
    for (let i = 0; i < 4; i++) l5 = splitPane(l5, l5.focus, 'row')!.layout
    const r5 = computeLayout(tileGrid(l5).tree).rects
    expect(Object.keys(r5)).toHaveLength(5)
    expect(Object.values(r5).reduce((s, r) => s + r.w * r.h, 0)).toBeCloseTo(1)
  })
  it('equalize gives three side-by-side panes a third each', () => {
    let l = split()
    l = split(l, 'p2', 'row')
    const { rects } = computeLayout(equalize(l).tree)
    expect(rects.p1.w).toBeCloseTo(1 / 3)
    expect(rects.p2.w).toBeCloseTo(1 / 3)
    expect(rects.p3.w).toBeCloseTo(1 / 3)
  })
})

describe('neighborPane', () => {
  it('finds left/right neighbours in a row and none past the edge', () => {
    const l = split(addTab(initialLayout(), 'a'))
    const { rects } = computeLayout(l.tree)
    const [a, b] = leaves(l.tree)
    expect(neighborPane(rects, a, 'right')).toBe(b)
    expect(neighborPane(rects, b, 'left')).toBe(a)
    expect(neighborPane(rects, a, 'left')).toBeNull()
    expect(neighborPane(rects, b, 'right')).toBeNull()
    expect(neighborPane(rects, a, 'down')).toBeNull()
  })
  it('in a 2x2 grid moves to the pane on that side, not diagonally', () => {
    let l = split(addTab(initialLayout(), 'a'))
    l = splitPane(l, leaves(l.tree)[0], 'col')!.layout
    l = splitPane(l, leaves(l.tree)[2], 'col')!.layout
    const { rects } = computeLayout(l.tree)
    const ids = leaves(l.tree) // tl, bl, tr, br
    expect(neighborPane(rects, ids[0], 'right')).toBe(ids[2])
    expect(neighborPane(rects, ids[0], 'down')).toBe(ids[1])
    expect(neighborPane(rects, ids[3], 'left')).toBe(ids[1])
    expect(neighborPane(rects, ids[3], 'up')).toBe(ids[2])
  })
  it('an unknown pane has no neighbour', () => {
    expect(neighborPane({}, 'x', 'right')).toBeNull()
  })
})

describe('swipeStep', () => {
  it('fires once per gesture, even while inertia keeps coming, and again after a pause', () => {
    const s = newSwipe()
    expect(swipeStep(s, { deltaX: 30, deltaY: 2 }, 0)).toBeNull()
    expect(swipeStep(s, { deltaX: 40, deltaY: 2 }, 16)).toBe('right')
    for (let t = 32; t < 400; t += 16) expect(swipeStep(s, { deltaX: 50, deltaY: 0 }, t)).toBeNull()
    expect(swipeStep(s, { deltaX: -70, deltaY: 0 }, 900)).toBe('left')
  })
  it('ignores vertical-ish scrolling', () => {
    const s = newSwipe()
    for (let t = 0; t < 320; t += 16) expect(swipeStep(s, { deltaX: 30, deltaY: 40 }, t)).toBeNull()
  })
  it('small drifts do not add up across separate gestures', () => {
    const s = newSwipe()
    expect(swipeStep(s, { deltaX: 40, deltaY: 0 }, 0)).toBeNull()
    expect(swipeStep(s, { deltaX: 40, deltaY: 0 }, 1000)).toBeNull()
  })
})

describe('stepTab', () => {
  it('moves the active tab left/right without wrapping', () => {
    let l = addTab(addTab(addTab(initialLayout(), 'a'), 'b'), 'c')
    expect(stepTab(l, 'right')).toBeNull()
    l = stepTab(l, 'left')!
    expect(focusedTerm(l)).toBe('b')
    l = stepTab(l, 'left')!
    expect(focusedTerm(l)).toBe('a')
    expect(stepTab(l, 'left')).toBeNull()
    expect(focusedTerm(stepTab(l, 'right')!)).toBe('b')
  })
  it('does nothing for an empty pane', () => {
    expect(stepTab(initialLayout(), 'right')).toBeNull()
  })
})
