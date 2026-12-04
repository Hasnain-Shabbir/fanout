import { describe, expect, it } from 'vitest'
import { diagnosticsText } from './diagnostics'

describe('diagnosticsText', () => {
  it('lists versions only', () => {
    const text = diagnosticsText({ appVersion: '0.1.0', electron: '41.0.0', chrome: '140.0', node: '24.1.0', arch: 'arm64', macos: '15.2' })
    expect(text).toBe('Fanout 0.1.0 (arm64)\nmacOS 15.2\nElectron 41.0.0, Chromium 140.0, Node 24.1.0')
  })
})
