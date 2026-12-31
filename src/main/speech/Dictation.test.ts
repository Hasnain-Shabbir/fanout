import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { SpeechEvent } from '../../shared/speech'
import { Dictation } from './Dictation'

const dir = mkdtempSync(join(tmpdir(), 'fanout-speech-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function helper(name: string, script: string): string {
  const file = join(dir, name)
  writeFileSync(file, `#!/bin/sh\n${script}\n`)
  chmodSync(file, 0o755)
  return file
}
const heard = helper(
  'heard',
  `[ "$1" = --check ] && { echo '{"type":"ok"}'; exit 0; }
echo '{"type":"ready"}'
echo '{"type":"text","text":"hello"}'
cat >/dev/null
echo '{"type":"done","text":"hello"}'`
)

function listen(file: string) {
  const events: [string, SpeechEvent][] = []
  let next: () => void = () => {}
  const dictation = new Dictation(file, (id, e) => {
    events.push([id, e])
    next()
  })
  const until = async (n: number) => {
    while (events.length < n) await new Promise<void>((r) => (next = r))
    return events
  }
  return { dictation, events, until }
}

describe('Dictation', () => {
  it('passes the words on and finishes when stopped', async () => {
    const { dictation, until } = listen(heard)
    expect(await dictation.available()).toBe(true)
    dictation.start('a')
    await until(2)
    dictation.stop('a')
    expect(await until(3)).toEqual([['a', { type: 'ready' }], ['a', { type: 'text', text: 'hello' }], ['a', { type: 'done' }]])
  })

  it('says nothing more about a cancelled or replaced session', async () => {
    const { dictation, events, until } = listen(heard)
    dictation.start('a')
    await until(1)
    dictation.start('b')
    await until(events.length + 2)
    const from = events.length
    dictation.stop('a')
    dictation.stop('b')
    await until(from + 1)
    expect(events.slice(from)).toEqual([['b', { type: 'done' }]])
  })

  it('reports a helper that dies, and one that is missing', async () => {
    const dies = listen(helper('dies', 'exit 1'))
    dies.dictation.start('a')
    expect((await dies.until(1))[0][1].type).toBe('error')
    const missing = listen(join(dir, 'missing'))
    expect(await missing.dictation.available()).toBe(false)
    missing.dictation.start('a')
    expect((await missing.until(1))[0][1].type).toBe('error')
  })
})
