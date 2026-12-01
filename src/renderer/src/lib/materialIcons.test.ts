import { describe, expect, it } from 'vitest'
import { fileIconStem, folderIconStem } from './materialIcons'

describe('fileIconStem', () => {
  it('maps common languages and frameworks by extension', () => {
    expect(fileIconStem('App.tsx')).toBe('react_ts')
    expect(fileIconStem('index.js')).toBe('javascript')
    expect(fileIconStem('main.ts')).toBe('typescript')
    expect(fileIconStem('app.rb')).toBe('ruby')
    expect(fileIconStem('lib.rs')).toBe('rust')
    expect(fileIconStem('main.go')).toBe('go')
    expect(fileIconStem('style.css')).toBe('css')
  })
  it('prefers well-known file names and compound extensions', () => {
    expect(fileIconStem('package.json')).toBe('nodejs')
    expect(fileIconStem('Dockerfile')).toBe('docker')
    expect(fileIconStem('app.test.ts')).toBe('test-ts')
    expect(fileIconStem('README.md')).toBe('readme')
  })
  it('falls back to the plain file icon', () => {
    expect(fileIconStem('mystery.zzzz')).toBe('file')
    expect(fileIconStem('noextension')).toBe('file')
    expect(fileIconStem('constructor')).toBe('file')
    expect(fileIconStem('__proto__')).toBe('file')
  })
})

describe('folderIconStem', () => {
  it('maps known folder names, open and closed', () => {
    expect(folderIconStem('src', false)).toBe('folder-src')
    expect(folderIconStem('src', true)).toBe('folder-src-open')
    expect(folderIconStem('node_modules', false)).toBe('folder-node')
    expect(folderIconStem('Components', false)).toBe('folder-components')
  })
  it('falls back to the plain folder', () => {
    expect(folderIconStem('whatever-dir', false)).toBe('folder')
    expect(folderIconStem('whatever-dir', true)).toBe('folder-open')
    expect(folderIconStem('constructor', false)).toBe('folder')
  })
})
