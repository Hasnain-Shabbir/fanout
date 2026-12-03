import { TERMINAL_THEMES, type TerminalTheme } from './terminalThemes'

/**
 * Whole-app colour themes (UI surfaces, code and diff colours, terminal). `vars` are CSS custom properties applied on <html>
 * by the renderer; `midnight` equals the defaults in styles/tokens.css. Pure data: no Electron, no DOM.
 */
export interface AppTheme {
  label: string
  vars: Readonly<Record<string, string>>
  terminal: TerminalTheme
}

// One Dark Pro's own terminal.ansi* values (Binaryify/OneDark-Pro themes/OneDark-Pro.json), not the older Atom palette.
const ONE_DARK_ANSI = ['#3f4451', '#e05561', '#8cc265', '#d18f52', '#4aa5f0', '#c162de', '#42b3c2', '#d7dae0', '#4f5666', '#ff616e', '#a5e075', '#f0a45d', '#4dc4ff', '#de73ff', '#4cd1e0', '#e6e6e6'] as const
const MONOKAI_ANSI = ['#272822', '#f92672', '#a6e22e', '#f4bf75', '#66d9ef', '#ae81ff', '#a1efe4', '#f8f8f2', '#75715e', '#f92672', '#a6e22e', '#f4bf75', '#66d9ef', '#ae81ff', '#a1efe4', '#f9f8f5'] as const
const SOLARIZED_ANSI = ['#073642', '#dc322f', '#859900', '#b58900', '#268bd2', '#d33682', '#2aa198', '#eee8d5', '#586e75', '#cb4b16', '#93a1a1', '#657b83', '#839496', '#6c71c4', '#93a1a1', '#fdf6e3'] as const

const FANOUT_ANSI = ['#141A19', '#F0716B', '#4FD08A', '#F5B83D', '#5AA9E6', '#B79CF0', '#3BC4D6', '#AAB6B1', '#4A5753', '#FF8F89', '#6FE3A5', '#FFCB66', '#7DBFF0', '#CDB8F6', '#6FDAE8', '#E9EEEC'] as const

const MIDNIGHT: AppTheme['vars'] = {
  bg: '#0b0e14', panel: '#0f1218', raised: '#151a24', hover: '#171c27', active: '#1c2233', line: '#1e2430', 'line-2': '#262d3b',
  'text-hi': '#ffffff', text: '#e6e9f0', 'text-2': '#c9cfdb', dim: '#8a93a6', faint: '#6f788c',
  accent: '#8b93ff', 'accent-bg': 'rgba(139, 147, 255, 0.16)', amber: '#f5b544', blue: '#4fb3ff', green: '#3dd68c', red: '#ff7b7b', danger: '#e5484d',
  field: '#0a0d12', surface: '#121722', 'btn-hover': '#1d2331', 'btn-active': '#232a3b', 'btn-border-hover': '#313a4d',
  'accent-strong': '#5a62e0', 'accent-strong-border': '#6e76f2', 'accent-strong-hover': '#6970ec', 'accent-strong-hover-border': '#8088ff', 'row-active': '#1e2538',
  'tk-kw': '#569cd6', 'tk-type': '#4ec9b0', 'tk-fn': '#dcdcaa', 'tk-str': '#ce9178', 'tk-num': '#b5cea8', 'tk-cm': '#6a9955', 'tk-var': '#9cdcfe', 'tk-re': '#d16969', 'tk-meta': '#c586c0',
  'diff-add': 'rgba(155, 185, 85, 0.14)', 'diff-add-gutter': 'rgba(155, 185, 85, 0.22)', 'diff-add-word': 'rgba(156, 204, 44, 0.33)', 'diff-add-sign': '#9ccc2c', 'diff-add-no': '#a8c765',
  'diff-del': 'rgba(255, 0, 0, 0.13)', 'diff-del-gutter': 'rgba(255, 60, 60, 0.2)', 'diff-del-word': 'rgba(255, 0, 0, 0.36)', 'diff-del-sign': '#f48771', 'diff-del-no': '#e07272',
  'diff-hunk-bg': 'rgba(38, 79, 120, 0.4)', 'diff-hunk-fg': '#75beff',
  'tree-mod': '#e2c08d', 'tree-add': '#73c991', 'tree-del': '#c74e39'
}

// Surfaces and text follow One Dark Pro's workbench colours: editor/title/tabs #282c34, side bar/status bar/widgets #21252b,
// borders #181a1f, body text #abb2bf (not brighter), secondary #9da5b4, comments/dim #7f848e, input #1d1f23, hover/selection #2c313a / #323842.
const ONE_DARK: AppTheme['vars'] = {
  bg: '#282c34', panel: '#21252b', raised: '#2c313a', hover: '#2c313a', active: '#323842', line: '#181a1f', 'line-2': '#3e4452',
  'text-hi': '#d7dae0', text: '#abb2bf', 'text-2': '#9da5b4', dim: '#7f848e', faint: '#5c6370',
  accent: '#528bff', 'accent-bg': 'rgba(82, 139, 255, 0.16)', amber: '#e5c07b', blue: '#61afef', green: '#98c379', red: '#e06c75', danger: '#e06c75',
  field: '#1d1f23', surface: '#21252b', 'btn-hover': '#323842', 'btn-active': '#404754', 'btn-border-hover': '#4e5666',
  'accent-strong': '#4d78cc', 'accent-strong-border': '#528bff', 'accent-strong-hover': '#5a86df', 'accent-strong-hover-border': '#7aa2ff', 'row-active': '#323842',
  'tk-kw': '#c678dd', 'tk-type': '#e5c07b', 'tk-fn': '#61afef', 'tk-str': '#98c379', 'tk-num': '#d19a66', 'tk-cm': '#7f848e', 'tk-var': '#e06c75', 'tk-re': '#56b6c2', 'tk-meta': '#56b6c2',
  'diff-add': 'rgba(152, 195, 121, 0.14)', 'diff-add-gutter': 'rgba(152, 195, 121, 0.24)', 'diff-add-word': 'rgba(152, 195, 121, 0.32)', 'diff-add-sign': '#98c379', 'diff-add-no': '#98c379',
  'diff-del': 'rgba(224, 108, 117, 0.15)', 'diff-del-gutter': 'rgba(224, 108, 117, 0.26)', 'diff-del-word': 'rgba(224, 108, 117, 0.36)', 'diff-del-sign': '#e06c75', 'diff-del-no': '#e06c75',
  'diff-hunk-bg': 'rgba(97, 175, 239, 0.14)', 'diff-hunk-fg': '#61afef',
  'tree-mod': '#e5c07b', 'tree-add': '#98c379', 'tree-del': '#e06c75'
}

const MONOKAI: AppTheme['vars'] = {
  bg: '#272822', panel: '#1f201b', raised: '#2f302a', hover: '#34352d', active: '#3e3d32', line: '#1a1b17', 'line-2': '#3b3c33',
  'text-hi': '#ffffff', text: '#f8f8f2', 'text-2': '#d6d6ce', dim: '#a59f85', faint: '#75715e',
  accent: '#f92672', 'accent-bg': 'rgba(249, 38, 114, 0.16)', amber: '#e6db74', blue: '#66d9ef', green: '#a6e22e', red: '#f92672', danger: '#f92672',
  field: '#1d1e19', surface: '#1f201b', 'btn-hover': '#3e3d32', 'btn-active': '#49483e', 'btn-border-hover': '#5a594b',
  'accent-strong': '#c4194f', 'accent-strong-border': '#f92672', 'accent-strong-hover': '#d81f5c', 'accent-strong-hover-border': '#ff5c93', 'row-active': '#3e3d32',
  'tk-kw': '#f92672', 'tk-type': '#66d9ef', 'tk-fn': '#a6e22e', 'tk-str': '#e6db74', 'tk-num': '#ae81ff', 'tk-cm': '#88846f', 'tk-var': '#fd971f', 'tk-re': '#e6db74', 'tk-meta': '#f92672',
  'diff-add': 'rgba(166, 226, 46, 0.12)', 'diff-add-gutter': 'rgba(166, 226, 46, 0.22)', 'diff-add-word': 'rgba(166, 226, 46, 0.3)', 'diff-add-sign': '#a6e22e', 'diff-add-no': '#a6e22e',
  'diff-del': 'rgba(249, 38, 114, 0.14)', 'diff-del-gutter': 'rgba(249, 38, 114, 0.25)', 'diff-del-word': 'rgba(249, 38, 114, 0.34)', 'diff-del-sign': '#f92672', 'diff-del-no': '#f92672',
  'diff-hunk-bg': 'rgba(102, 217, 239, 0.12)', 'diff-hunk-fg': '#66d9ef',
  'tree-mod': '#e6db74', 'tree-add': '#a6e22e', 'tree-del': '#f92672'
}

const SOLARIZED: AppTheme['vars'] = {
  bg: '#002b36', panel: '#00252f', raised: '#073642', hover: '#0a3c49', active: '#0f4655', line: '#0b3a46', 'line-2': '#124a58',
  'text-hi': '#eee8d5', text: '#93a1a1', 'text-2': '#839496', dim: '#70878d', faint: '#586e75',
  accent: '#268bd2', 'accent-bg': 'rgba(38, 139, 210, 0.18)', amber: '#b58900', blue: '#268bd2', green: '#859900', red: '#dc322f', danger: '#dc322f',
  field: '#00212a', surface: '#00252f', 'btn-hover': '#0f4655', 'btn-active': '#14525f', 'btn-border-hover': '#1d6070',
  'accent-strong': '#1f6fa8', 'accent-strong-border': '#268bd2', 'accent-strong-hover': '#2680c0', 'accent-strong-hover-border': '#4aa3e3', 'row-active': '#0f4655',
  'tk-kw': '#859900', 'tk-type': '#b58900', 'tk-fn': '#268bd2', 'tk-str': '#2aa198', 'tk-num': '#d33682', 'tk-cm': '#586e75', 'tk-var': '#cb4b16', 'tk-re': '#dc322f', 'tk-meta': '#cb4b16',
  'diff-add': 'rgba(133, 153, 0, 0.18)', 'diff-add-gutter': 'rgba(133, 153, 0, 0.28)', 'diff-add-word': 'rgba(133, 153, 0, 0.38)', 'diff-add-sign': '#a3b800', 'diff-add-no': '#a3b800',
  'diff-del': 'rgba(220, 50, 47, 0.16)', 'diff-del-gutter': 'rgba(220, 50, 47, 0.27)', 'diff-del-word': 'rgba(220, 50, 47, 0.36)', 'diff-del-sign': '#ef5350', 'diff-del-no': '#ef5350',
  'diff-hunk-bg': 'rgba(38, 139, 210, 0.16)', 'diff-hunk-fg': '#4aa3e3',
  'tree-mod': '#b58900', 'tree-add': '#859900', 'tree-del': '#dc322f'
}

const FANOUT: AppTheme['vars'] = {
  bg: '#101514', panel: '#141A19', raised: '#1B2220', hover: '#1E2826', active: '#1D2A2C', line: '#263029', 'line-2': '#36423D',
  'text-hi': '#ffffff', text: '#E9EEEC', 'text-2': '#CBD4D0', dim: '#AAB6B1', faint: '#86938E',
  accent: '#3BC4D6', 'accent-bg': 'rgba(59, 196, 214, 0.16)', amber: '#F5B83D', blue: '#5AA9E6', green: '#4FD08A', red: '#F0716B', danger: '#E5484D',
  field: '#0D1110', surface: '#171E1C', 'btn-hover': '#222C29', 'btn-active': '#2A3633', 'btn-border-hover': '#46544E',
  'accent-strong': '#0E7C8C', 'accent-strong-border': '#3BC4D6', 'accent-strong-hover': '#129AAD', 'accent-strong-hover-border': '#6FDAE8', 'row-active': '#1D2A2C',
  'tk-kw': '#569cd6', 'tk-type': '#4ec9b0', 'tk-fn': '#dcdcaa', 'tk-str': '#ce9178', 'tk-num': '#b5cea8', 'tk-cm': '#6a9955', 'tk-var': '#9cdcfe', 'tk-re': '#d16969', 'tk-meta': '#c586c0',
  'diff-add': 'rgba(79, 208, 138, 0.13)', 'diff-add-gutter': 'rgba(79, 208, 138, 0.22)', 'diff-add-word': 'rgba(79, 208, 138, 0.33)', 'diff-add-sign': '#4FD08A', 'diff-add-no': '#6FE3A5',
  'diff-del': 'rgba(240, 113, 107, 0.13)', 'diff-del-gutter': 'rgba(240, 113, 107, 0.2)', 'diff-del-word': 'rgba(240, 113, 107, 0.36)', 'diff-del-sign': '#F0716B', 'diff-del-no': '#E07A74',
  'diff-hunk-bg': 'rgba(59, 196, 214, 0.14)', 'diff-hunk-fg': '#6FDAE8',
  'tree-mod': '#F5B83D', 'tree-add': '#4FD08A', 'tree-del': '#F0716B'
}

export const APP_THEMES = {
  fanout: { label: 'Fanout (default)', vars: FANOUT, terminal: { label: 'Fanout', background: '#101514', foreground: '#E9EEEC', cursor: '#3BC4D6', selection: '#1D3A40', ansi: FANOUT_ANSI } },
  midnight: { label: 'Midnight', vars: MIDNIGHT, terminal: TERMINAL_THEMES.midnight },
  'one-dark': { label: 'One Dark Pro', vars: ONE_DARK, terminal: { label: 'One Dark Pro', background: '#282c34', foreground: '#abb2bf', cursor: '#528bff', selection: '#404550', ansi: ONE_DARK_ANSI } },
  monokai: { label: 'Monokai', vars: MONOKAI, terminal: { label: 'Monokai', background: '#272822', foreground: '#f8f8f2', cursor: '#f8f8f0', selection: '#49483e', ansi: MONOKAI_ANSI } },
  'solarized-dark': { label: 'Solarized Dark', vars: SOLARIZED, terminal: { label: 'Solarized Dark', background: '#002b36', foreground: '#839496', cursor: '#93a1a1', selection: '#073642', ansi: SOLARIZED_ANSI } }
} as const satisfies Record<string, AppTheme>

export type AppThemeId = keyof typeof APP_THEMES
export const isAppThemeId = (v: unknown): v is AppThemeId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(APP_THEMES, v)

/** `midnight` in the terminal-theme setting means "follow the app theme"; any other choice is an explicit override. */
export function resolveTerminalTheme(terminalTheme: keyof typeof TERMINAL_THEMES, appTheme: AppThemeId): TerminalTheme {
  return terminalTheme === 'midnight' ? APP_THEMES[appTheme].terminal : (TERMINAL_THEMES[terminalTheme] as TerminalTheme)
}
