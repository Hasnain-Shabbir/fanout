/** Terminal colour presets (background / text / cursor / selection). The ANSI palette stays xterm's default. */
export interface TerminalTheme {
  label: string
  background: string
  foreground: string
  cursor: string
  selection: string
  /** Optional 16-colour palette (black..white, then the bright row). Omitted = xterm's default palette. */
  ansi?: readonly string[]
  /** Light background: decorations (markdown styling) use the dark-on-light palette. */
  light?: boolean
}

/** Darker, readable-on-white palette for the light theme (xterm's default yellow/cyan/white vanish on a light background). */
const LIGHT_ANSI = ['#2B2F36', '#C0392B', '#1E7B34', '#9A6700', '#1F5FBF', '#8E3FB5', '#0E7C86', '#5A6270', '#4A5160', '#D84A3A', '#2A9A45', '#B07A00', '#3A78DA', '#A55CC9', '#1796A3', '#1F2328'] as const

/** Dark palette tuned for reading: the "dim" grey (bright black) is raised well above xterm's default, hues are softened but stay distinct. */
const READING_ANSI = ['#2B2F38', '#FF7B72', '#7EE787', '#E3B341', '#79C0FF', '#D2A8FF', '#76E3EA', '#D5D9E3', '#9AA3B2', '#FFA198', '#9BF0A4', '#F2CC60', '#A5D6FF', '#E2C5FF', '#A5F3F8', '#FFFFFF'] as const

export const TERMINAL_THEMES = {
  midnight: { label: 'Follow the app theme (default)', background: '#0B0E14', foreground: '#D5D9E3', cursor: '#8B93FF', selection: '#8B93FF40' },
  graphite: { label: 'Graphite (softer, neutral)', background: '#1C1E24', foreground: '#E4E6EB', cursor: '#9AA4FF', selection: '#9AA4FF3A' },
  paper: { label: 'Paper (light, easy on the eyes)', background: '#FAF8F3', foreground: '#2B2F36', cursor: '#3A5BD9', selection: '#3A5BD933', ansi: LIGHT_ANSI, light: true },
  reading: { label: 'Reading (bright text, readable dim grey)', background: '#15181E', foreground: '#EDEFF4', cursor: '#9AA4FF', selection: '#9AA4FF40', ansi: READING_ANSI },
  contrast: { label: 'High contrast', background: '#000000', foreground: '#FFFFFF', cursor: '#FFD866', selection: '#FFFFFF44' }
} as const satisfies Record<string, TerminalTheme>

export type TerminalThemeId = keyof typeof TERMINAL_THEMES
export const isThemeId = (v: unknown): v is TerminalThemeId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(TERMINAL_THEMES, v)
