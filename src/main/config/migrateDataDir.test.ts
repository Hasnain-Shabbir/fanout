import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DATA_DIR_NAME, LEGACY_DATA_DIR_NAME, migrateLegacyDataDir } from './migrateDataDir'

let appData: string
const legacy = () => join(appData, LEGACY_DATA_DIR_NAME)
const fresh = () => join(appData, DATA_DIR_NAME)

beforeEach(() => {
  appData = mkdtempSync(join(tmpdir(), 'fanout-migrate-'))
})
afterEach(() => rmSync(appData, { recursive: true, force: true }))

describe('migrateLegacyDataDir', () => {
  it('does nothing when there is no old folder', () => {
    expect(migrateLegacyDataDir(appData)).toBe('nothing-to-do')
    expect(existsSync(fresh())).toBe(false)
  })

  it('copies config and groups, leaves the old folder intact, skips hooks/', () => {
    mkdirSync(join(legacy(), 'groups', 'g1'), { recursive: true })
    mkdirSync(join(legacy(), 'hooks'))
    writeFileSync(join(legacy(), 'config.json'), '{"schemaVersion":1}')
    writeFileSync(join(legacy(), 'groups', 'g1', 'GROUP.md'), 'x')
    writeFileSync(join(legacy(), 'hooks', 'wt-claude-hook.sh'), '#!/bin/sh')
    expect(migrateLegacyDataDir(appData)).toBe('copied')
    expect(readFileSync(join(fresh(), 'config.json'), 'utf8')).toBe('{"schemaVersion":1}')
    expect(existsSync(join(fresh(), 'groups', 'g1', 'GROUP.md'))).toBe(true)
    expect(existsSync(join(fresh(), 'hooks'))).toBe(false)
    expect(existsSync(join(legacy(), 'config.json'))).toBe(true)
    expect(existsSync(join(legacy(), 'hooks', 'wt-claude-hook.sh'))).toBe(true)
    expect(existsSync(`${fresh()}.migrating`)).toBe(false)
  })

  it('never overwrites an existing new folder', () => {
    mkdirSync(legacy())
    mkdirSync(fresh())
    writeFileSync(join(legacy(), 'config.json'), 'old')
    writeFileSync(join(fresh(), 'config.json'), 'new')
    expect(migrateLegacyDataDir(appData)).toBe('nothing-to-do')
    expect(readFileSync(join(fresh(), 'config.json'), 'utf8')).toBe('new')
  })

  it('does not copy symlinks', () => {
    mkdirSync(legacy())
    writeFileSync(join(legacy(), 'config.json'), '{}')
    symlinkSync('/etc/hosts', join(legacy(), 'link'))
    expect(migrateLegacyDataDir(appData)).toBe('copied')
    expect(existsSync(join(fresh(), 'config.json'))).toBe(true)
    expect(() => lstatSync(join(fresh(), 'link'))).toThrow()
  })

  it('ignores a stray file named like the old folder', () => {
    writeFileSync(legacy(), 'not a dir')
    expect(migrateLegacyDataDir(appData)).toBe('nothing-to-do')
  })
})
