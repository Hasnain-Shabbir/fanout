import { describe, expect, it } from 'vitest'
import { suggestions } from './slashMenu'

const menu = {
  commands: [
    { name: 'compact', description: 'c', argumentHint: '' },
    { name: 'autocompact', description: 'a', argumentHint: '' },
    { name: 'model', description: 'm', argumentHint: '<model>' }
  ],
  models: [{ value: 'opus', label: 'Opus', description: '' }, { value: 'haiku', label: 'Haiku', description: '' }]
}
const inserts = (draft: string) => suggestions(draft, menu).map((s) => s.insert)

describe('suggestions', () => {
  it('lists commands, prefix matches first', () => {
    expect(inserts('/')).toEqual(['/autocompact', '/compact', '/model '])
    expect(inserts('/comp')).toEqual(['/compact', '/autocompact'])
  })
  it('offers models after /model', () => {
    expect(inserts('/model ')).toEqual(['/model opus', '/model haiku'])
    expect(inserts('/model hai')).toEqual(['/model haiku'])
  })
  it('stays closed for ordinary text and command arguments', () => {
    expect(inserts('hello /')).toEqual([])
    expect(inserts('/compact keep the plan')).toEqual([])
    expect(inserts('/a\nb')).toEqual([])
  })
})
