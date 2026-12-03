/** Which CodeMirror language a file gets (pure; the extension objects are built in `CodeEditor.tsx`). `null` = plain text. */
export type EditorLang = 'ts' | 'tsx' | 'js' | 'jsx' | 'json' | 'css' | 'html' | 'markdown' | 'python'

const BY_EXT: Record<string, EditorLang> = {
  ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'tsx', js: 'js', mjs: 'js', cjs: 'js', jsx: 'jsx',
  json: 'json', jsonc: 'json', css: 'css', html: 'html', htm: 'html', svg: 'html', vue: 'html',
  md: 'markdown', mdx: 'markdown', py: 'python'
}

export function editorLangFor(path: string): EditorLang | null {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? (BY_EXT[name.slice(dot + 1)] ?? null) : null
}
