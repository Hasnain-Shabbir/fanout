import { File, FileArchive, FileCode, FileCog, FileImage, FileJson, FileLock, FileText, FileTerminal, FileType, Database, FlaskConical, type LucideIcon } from 'lucide-react'

export interface FileIcon {
  icon: LucideIcon
  color: string
}

/** Same lucide family as the rest of the UI; the extension decides the glyph and a recognisable tint. */
const BY_EXT: Record<string, FileIcon> = {
  ts: { icon: FileCode, color: '#3b9eff' },
  tsx: { icon: FileCode, color: '#3bc7ff' },
  js: { icon: FileCode, color: '#e6c84f' },
  jsx: { icon: FileCode, color: '#e6c84f' },
  mjs: { icon: FileCode, color: '#e6c84f' },
  cjs: { icon: FileCode, color: '#e6c84f' },
  py: { icon: FileCode, color: '#5aa0d6' },
  rb: { icon: FileCode, color: '#e0584f' },
  go: { icon: FileCode, color: '#4fd1c5' },
  rs: { icon: FileCode, color: '#e08a5a' },
  java: { icon: FileCode, color: '#d9884a' },
  kt: { icon: FileCode, color: '#a98af0' },
  swift: { icon: FileCode, color: '#f0803c' },
  php: { icon: FileCode, color: '#8c9be0' },
  c: { icon: FileCode, color: '#6f9bd8' },
  h: { icon: FileCode, color: '#6f9bd8' },
  cpp: { icon: FileCode, color: '#6f9bd8' },
  cs: { icon: FileCode, color: '#8f7be0' },
  html: { icon: FileCode, color: '#e8774f' },
  vue: { icon: FileCode, color: '#4fc08d' },
  svelte: { icon: FileCode, color: '#ff6a3d' },
  css: { icon: FileType, color: '#6f8bff' },
  scss: { icon: FileType, color: '#d66fa8' },
  less: { icon: FileType, color: '#6f8bff' },
  json: { icon: FileJson, color: '#d8b45a' },
  jsonc: { icon: FileJson, color: '#d8b45a' },
  yml: { icon: FileCog, color: '#c77a7a' },
  yaml: { icon: FileCog, color: '#c77a7a' },
  toml: { icon: FileCog, color: '#c77a7a' },
  ini: { icon: FileCog, color: '#9aa4b8' },
  env: { icon: FileLock, color: '#8fd18a' },
  md: { icon: FileText, color: '#9fb4d4' },
  mdx: { icon: FileText, color: '#9fb4d4' },
  txt: { icon: FileText, color: '#9aa4b8' },
  sh: { icon: FileTerminal, color: '#8fd18a' },
  zsh: { icon: FileTerminal, color: '#8fd18a' },
  bash: { icon: FileTerminal, color: '#8fd18a' },
  sql: { icon: Database, color: '#d8a05a' },
  png: { icon: FileImage, color: '#b78af0' },
  jpg: { icon: FileImage, color: '#b78af0' },
  jpeg: { icon: FileImage, color: '#b78af0' },
  gif: { icon: FileImage, color: '#b78af0' },
  webp: { icon: FileImage, color: '#b78af0' },
  svg: { icon: FileImage, color: '#f0a050' },
  ico: { icon: FileImage, color: '#b78af0' },
  zip: { icon: FileArchive, color: '#c9a45a' },
  gz: { icon: FileArchive, color: '#c9a45a' },
  tar: { icon: FileArchive, color: '#c9a45a' },
  lock: { icon: FileLock, color: '#8a93a6' }
}

const BY_NAME: Record<string, FileIcon> = {
  'package.json': { icon: FileJson, color: '#8fd18a' },
  'package-lock.json': { icon: FileLock, color: '#8a93a6' },
  'tsconfig.json': { icon: FileCog, color: '#3b9eff' },
  dockerfile: { icon: FileCog, color: '#4f9be8' },
  makefile: { icon: FileTerminal, color: '#8fd18a' },
  '.gitignore': { icon: FileCog, color: '#e08a5a' },
  '.env': { icon: FileLock, color: '#8fd18a' },
  license: { icon: FileText, color: '#d8b45a' }
}

const DEFAULT: FileIcon = { icon: File, color: '#8a93a6' }
const TEST = /\.(?:test|spec)\.[a-z0-9]+$/i

export function fileIconFor(name: string): FileIcon {
  const lower = name.toLowerCase()
  if (TEST.test(lower)) return { icon: FlaskConical, color: '#8fd18a' }
  const byName = BY_NAME[lower]
  if (byName) return byName
  if (lower.startsWith('.env')) return BY_NAME['.env']
  const dot = lower.lastIndexOf('.')
  return (dot > 0 || (dot === 0 && lower.length > 1 && !BY_NAME[lower]) ? BY_EXT[lower.slice(dot + 1)] : undefined) ?? DEFAULT
}
