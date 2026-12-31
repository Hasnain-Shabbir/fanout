import { describe, expect, it } from 'vitest'
import { MAX_SPEECH_CHARS, parseSpeechLine, withDictation } from './speech'

describe('parseSpeechLine', () => {
  it('reads the helper events', () => {
    expect(parseSpeechLine('{"type":"ready","locale":"en-IN"}')).toEqual({ type: 'ready' })
    expect(parseSpeechLine('{"type":"text","text":"hello"}')).toEqual({ type: 'text', text: 'hello' })
    expect(parseSpeechLine('{"type":"error","code":"denied","message":"No"}')).toEqual({ type: 'error', message: 'No' })
  })
  it('ignores anything else and caps the text', () => {
    for (const line of ['', 'warning: x', '{"type":"text"}', '{"type":"other"}', 'null']) expect(parseSpeechLine(line)).toBeNull()
    const long = parseSpeechLine(JSON.stringify({ type: 'text', text: 'a'.repeat(MAX_SPEECH_CHARS + 5) }))
    expect(long).toEqual({ type: 'text', text: 'a'.repeat(MAX_SPEECH_CHARS) })
  })
})

describe('withDictation', () => {
  it('adds what was heard after the draft', () => {
    expect(withDictation('', 'run it')).toBe('run it')
    expect(withDictation('Please', 'run it')).toBe('Please run it')
    expect(withDictation('Please\n', 'run it')).toBe('Please\nrun it')
    expect(withDictation('Please', '')).toBe('Please')
  })
})
