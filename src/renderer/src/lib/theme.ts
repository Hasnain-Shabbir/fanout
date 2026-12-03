import { APP_THEMES, type AppThemeId } from '@shared/appThemes'

/** Apply an app theme: every variable is set on <html> (the defaults in styles/tokens.css are only the first-paint fallback). */
export function applyAppTheme(id: AppThemeId, root: HTMLElement = document.documentElement): void {
  for (const [k, v] of Object.entries(APP_THEMES[id].vars)) root.style.setProperty(`--${k}`, v)
  root.dataset.theme = id
}
