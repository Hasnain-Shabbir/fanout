/** Which CodeMirror language a file gets (pure; the extension objects are built in `editorLanguages.ts`). `null` = plain text. */
export type EditorLang = 'ts' | 'tsx' | 'js' | 'jsx' | 'json' | 'css' | 'html' | 'markdown' | 'python' | 'ruby' | 'shell' | 'yaml' | 'toml' | 'go' | 'rust' | 'swift' | 'sql' | 'xml' | 'dockerfile'

const BY_EXT: Record<string, EditorLang> = {
  ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'tsx', js: 'js', mjs: 'js', cjs: 'js', jsx: 'jsx',
  json: 'json', jsonc: 'json', css: 'css', scss: 'css', html: 'html', htm: 'html', svg: 'html', vue: 'html', erb: 'html',
  md: 'markdown', mdx: 'markdown', py: 'python',
  rb: 'ruby', rake: 'ruby', gemspec: 'ruby', ru: 'ruby',
  sh: 'shell', bash: 'shell', zsh: 'shell', yml: 'yaml', yaml: 'yaml', toml: 'toml',
  go: 'go', rs: 'rust', swift: 'swift', sql: 'sql', xml: 'xml', plist: 'xml', dockerfile: 'dockerfile'
}

const BY_NAME: Record<string, EditorLang> = {
  gemfile: 'ruby', rakefile: 'ruby', guardfile: 'ruby', brewfile: 'ruby',
  dockerfile: 'dockerfile', '.zshrc': 'shell', '.bashrc': 'shell', '.zprofile': 'shell', '.profile': 'shell'
}

export function editorLangFor(path: string): EditorLang | null {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const dot = name.lastIndexOf('.')
  return BY_NAME[name] ?? (dot >= 0 ? (BY_EXT[name.slice(dot + 1)] ?? null) : null)
}
