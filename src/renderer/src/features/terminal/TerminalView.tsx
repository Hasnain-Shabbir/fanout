import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal } from '@xterm/xterm'
import { useEffect, useRef, type CSSProperties } from 'react'
import { cleanCopy } from '@shared/cleanCopy'
import { comboFromEvent } from '@shared/keybindings'
import { findFileLinks } from '@shared/links'
import { resolveTerminalTheme, type AppThemeId } from '@shared/appThemes'
import type { TerminalTheme, TerminalThemeId } from '@shared/terminalThemes'
import { attachMarkdownStyling, type MarkdownStyling } from '../../lib/mdDecorations'
import { DARK_PALETTE, LIGHT_PALETTE } from '../../lib/mdStyle'
import { cursorIndex, deleteSequence, extendSelection, isEmptySel, isInsideRules, looksLikePromptRow, promptChars, selectedText, selectionCells, type PChar, type Sel, type SelectKey } from '../../lib/promptEdit'

interface Props {
  ptyId: string
  projectId: string
  worktreePath: string
  onError: (e: unknown) => void
  /** Click on a file link: `external` when ⇧ was held (open in the editor instead of Fanout). */
  onOpenLink: (ref: { path: string; line?: number; col?: number }, external: boolean) => void
  visible: boolean
  /** Where the terminal sits (its tile). Only position/size change; the xterm stays mounted. */
  rect: CSSProperties
  /** Changes whenever the tile changes, to trigger a refit + pty resize. */
  layoutKey: string
  /** The current terminal (receives keyboard focus). Other visible tiles are not focused. */
  focused: boolean
  /** The user clicked/focused inside this terminal (used to move "current" to it in split view). */
  onFocusPane: () => void
  scrollback: number
  fontSize: number
  cursorBlink: boolean
  copyClean: boolean
  fontFamily: string
  lineHeightPct: number
  letterSpacing: number
  terminalTheme: TerminalThemeId
  appTheme: AppThemeId
  /** Max text columns (0 = full width). The terminal is centred and the pty follows the cap. */
  readingWidthCols: number
  /** xterm minimumContrastRatio (1 = off). */
  minimumContrastRatio: number
  /** Colour raw markdown / diff blocks (Claude terminals only; the caller passes false for shells). */
  markdownStyling: boolean
  /** Claude terminals only: ⌥⇧←/→, ⌘⇧←/→ and ⌘A select text in the prompt line (see lib/promptEdit). */
  promptEdit: boolean
  terminalKeys: Record<string, string>
}

const xtermTheme = (id: TerminalThemeId, app: AppThemeId) => {
  const t: TerminalTheme = resolveTerminalTheme(id, app)
  const base = { background: t.background, foreground: t.foreground, cursor: t.cursor, selectionBackground: t.selection }
  const a = t.ansi
  if (!a) return base
  const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite']
  return { ...base, ...Object.fromEntries(names.map((n, i) => [n, a[i]])) }
}

/**
 * One xterm per pty. The component stays mounted (hidden with display:none) while the user
 * looks at another worktree, so scrollback and the running process are never lost.
 */
export function TerminalView({ ptyId, projectId, worktreePath, onError, onOpenLink, visible, rect, layoutKey, focused, onFocusPane, scrollback, fontSize, cursorBlink, copyClean, fontFamily, lineHeightPct, letterSpacing, terminalTheme, readingWidthCols, minimumContrastRatio, markdownStyling, promptEdit, terminalKeys, appTheme }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const term = useRef<Terminal | null>(null)
  const fit = useRef<FitAddon | null>(null)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const onOpenLinkRef = useRef(onOpenLink)
  onOpenLinkRef.current = onOpenLink
  const onFocusPaneRef = useRef(onFocusPane)
  onFocusPaneRef.current = onFocusPane
  const focusedRef = useRef(focused)
  focusedRef.current = focused
  const promptEditRef = useRef(promptEdit)
  promptEditRef.current = promptEdit
  /** Our own selection overlay in the prompt line: the row it was made on, that row's text then, and the range. */
  const promptSel = useRef<{ y: number; text: string; sel: Sel } | null>(null)
  const copyCleanRef = useRef(copyClean)
  copyCleanRef.current = copyClean
  const mdRef = useRef<MarkdownStyling | null>(null)
  const widthCapRef = useRef(readingWidthCols)
  widthCapRef.current = readingWidthCols
  /** Fits to the tile, but never wider than the reading-width cap (one resize, so the pty gets one SIGWINCH). */
  const fitNow = useRef<() => void>(() => {})
  const terminalKeysRef = useRef(terminalKeys)
  terminalKeysRef.current = terminalKeys

  useEffect(() => {
    const t = new Terminal({
      scrollback,
      fontSize,
      fontFamily,
      lineHeight: lineHeightPct / 100,
      letterSpacing,
      cursorBlink,
      smoothScrollDuration: 0,
      scrollSensitivity: 1,
      allowProposedApi: true,
      macOptionIsMeta: true,
      minimumContrastRatio,
      theme: xtermTheme(terminalTheme, appTheme)
    })
    const f = new FitAddon()
    t.loadAddon(f)
    fitNow.current = () => {
      const dims = f.proposeDimensions()
      if (!dims || Number.isNaN(dims.cols) || Number.isNaN(dims.rows)) return
      const cap = widthCapRef.current
      const cols = cap > 0 ? Math.min(dims.cols, cap) : dims.cols
      if (t.cols === cols && t.rows === dims.rows) return
      // Same as FitAddon.fit(): clear the renderer first to avoid a flash of stale cells.
      ;(t as unknown as { _core?: { _renderService?: { clear?: () => void } } })._core?._renderService?.clear?.()
      t.resize(cols, dims.rows)
    }
    t.loadAddon(new WebLinksAddon((_e, uri) => window.open(uri)))
    t.open(host.current!)

    // Clickable path / path:line / path:line:col. Candidates are parsed here (pure), but a link only
    // appears if main confirms the file really exists inside THIS worktree (realpath containment);
    // the click goes back through main, which re-validates and runs `code -g`.
    const seen = new Map<string, { ok: boolean; at: number }>()
    const exists = async (paths: string[]): Promise<boolean[]> => {
      const now = Date.now()
      const need = [...new Set(paths.filter((x) => (seen.get(x)?.at ?? 0) < now - 3000))]
      if (need.length) {
        try {
          const ok = await window.api.checkLinks(projectId, worktreePath, need)
          need.forEach((x, i) => seen.set(x, { ok: ok[i] === true, at: now }))
        } catch {
          need.forEach((x) => seen.set(x, { ok: false, at: now }))
        }
        if (seen.size > 500) seen.clear()
      }
      return paths.map((x) => seen.get(x)?.ok === true)
    }
    const linkProvider = t.registerLinkProvider({
      provideLinks(y, cb) {
        const text = t.buffer.active.getLine(y - 1)?.translateToString(true)
        const found = text ? findFileLinks(text) : []
        if (!found.length) return cb(undefined)
        void exists(found.map((m) => m.path)).then((ok) =>
          cb(
            found
              .filter((_, i) => ok[i])
              .map((m) => ({
                range: { start: { x: m.start + 1, y }, end: { x: m.end, y } },
                text: m.text,
                decorations: { underline: true, pointerCursor: true },
                activate: (e: MouseEvent) => onOpenLinkRef.current({ path: m.path, line: m.line, col: m.col }, e.shiftKey)
              }))
          )
        )
      }
    })
    term.current = t
    fit.current = f
    const md = attachMarkdownStyling(t, (text) => void navigator.clipboard.writeText(text).catch((err) => onErrorRef.current(err)))
    mdRef.current = md

    const offData = window.api.pty.onData(ptyId, (data) => t.write(data))
    const offExit = window.api.pty.onExit((id, code) => {
      if (id === ptyId) t.write(`\r\n\x1b[2m[process exited with code ${code}]\x1b[0m\r\n`)
    })
    const input = t.onData((d) => window.api.pty.write(ptyId, d))
    const resize = t.onResize(({ cols, rows }) => window.api.pty.resize(ptyId, cols, rows))

    // Cmd+K clears, like Terminal.app.
    /** The prompt row under the cursor, or null when the cursor is not in Claude's input box (or the box shows its placeholder). */
    const readPrompt = (): { y: number; text: string; chars: PChar[]; cursor: number } | null => {
      const b = t.buffer.active
      if (b.type !== 'normal') return null
      const y = b.baseY + b.cursorY
      const line = b.getLine(y)
      if (!line) return null
      const text = line.translateToString(true)
      if (!looksLikePromptRow(text)) return null
      const near: string[] = []
      for (let i = -12; i <= 12; i++) near.push(b.getLine(y + i)?.translateToString(true) ?? '')
      if (!isInsideRules(near, 12)) return null
      if (line.getCell(2)?.isDim()) return null // the dim placeholder, not typed text
      const cells: PChar[] = []
      for (let x = 0; x < t.cols; x++) {
        const c = line.getCell(x)
        if (!c || c.getWidth() === 0) continue
        cells.push({ text: c.getChars() || ' ', col: x, width: c.getWidth() })
      }
      const chars = promptChars(cells)
      return { y, text, chars, cursor: cursorIndex(chars, b.cursorX) }
    }
    const dropSel = () => {
      if (promptSel.current) t.clearSelection()
      promptSel.current = null
    }
    /** Returns true when the key was fully handled here (the terminal then must not process it). */
    const handlePromptKey = (e: KeyboardEvent): boolean => {
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
      const key: SelectKey | null =
        e.code === 'ArrowLeft' || e.code === 'ArrowRight'
          ? e.shiftKey && e.altKey && !e.metaKey && !e.ctrlKey
            ? e.code === 'ArrowLeft' ? 'word-left' : 'word-right'
            : e.shiftKey && e.metaKey && !e.altKey && !e.ctrlKey
              ? e.code === 'ArrowLeft' ? 'line-start' : 'line-end'
              : null
          : e.code === 'KeyA' && e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey
            ? 'all'
            : null
      const mine = promptSel.current
      const p = key || mine ? readPrompt() : null
      const valid = !!(mine && p && t.hasSelection() && mine.y === p.y && mine.text === p.text)
      if (mine && !valid) dropSel()
      if (key) {
        if (!p || p.chars.length === 0) return false
        e.preventDefault()
        const next = extendSelection(valid ? mine!.sel : null, key, p.chars, p.cursor)
        const r = isEmptySel(next) ? null : selectionCells(p.chars, next)
        if (!r) {
          dropSel()
          return true
        }
        promptSel.current = { y: p.y, text: p.text, sel: next }
        t.select(r.col, p.y, r.length)
        return true
      }
      if (!valid || !p) return false
      const s = mine!.sel
      const send = () => {
        const seq = deleteSequence(p.cursor, s)
        if (seq) window.api.pty.write(ptyId, seq)
        dropSel()
      }
      if (e.key === 'Shift' || e.key === 'Meta' || e.key === 'Alt' || e.key === 'Control') return false // modifier alone: keep the selection
      if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyC') return false // native copy of the highlighted text
      if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyX') {
        e.preventDefault()
        void navigator.clipboard.writeText(selectedText(p.chars, s)).catch((err) => onErrorRef.current(err))
        send()
        return true
      }
      if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyV') {
        send() // replaces the selection: delete first, then the paste goes through as usual
        return false
      }
      if (plain && (e.key === 'Backspace' || e.key === 'Delete')) {
        e.preventDefault()
        send()
        return true
      }
      if (!e.metaKey && !e.ctrlKey && e.key.length === 1) {
        send() // typing over the selection: delete first, then the character goes through as usual
        return false
      }
      dropSel() // arrows, Enter, Escape, ...: the selection ends and the key does what it always did
      return false
    }

    t.attachCustomKeyEventHandler((e) => {
      if (e.type === 'keydown' && e.metaKey && e.key === 'k') {
        t.clear()
        return false
      }
      // Copy: Cmd+Shift+C always copies "clean" text; plain Cmd+C does too when the setting is on.
      // Only with a selection, so nothing is intercepted otherwise.
      if (e.type === 'keydown' && e.metaKey && !e.altKey && !e.ctrlKey && e.code === 'KeyC' && (e.shiftKey || copyCleanRef.current) && t.hasSelection()) {
        e.preventDefault() // keep the menu's native Copy from replacing it with the raw selection
        void navigator.clipboard.writeText(cleanCopy(t.getSelection())).catch((err) => onErrorRef.current(err))
        return false
      }
      // Selecting text in Claude's prompt line (after the user's own terminal keys, so a custom mapping wins).
      if (e.type === 'keydown' && promptEditRef.current && !terminalKeysRef.current[comboFromEvent(e) ?? '']) {
        if (handlePromptKey(e)) return false
      }
      // User-defined terminal keys (settings.terminalKeys), e.g. Shift+Enter -> ESC CR so Claude Code gets a newline.
      if (e.type === 'keydown') {
        const combo = comboFromEvent(e)
        const send = combo ? terminalKeysRef.current[combo] : undefined
        if (send !== undefined) {
          e.preventDefault()
          window.api.pty.write(ptyId, send)
          return false
        }
      }
      return true
    })

    const ro = new ResizeObserver(() => {
      if (host.current && host.current.offsetParent !== null) fitNow.current()
    })
    ro.observe(host.current!)

    // Focusing (clicking) a tile makes it the current terminal.
    const hostEl = host.current!
    const onFocusIn = () => onFocusPaneRef.current()
    hostEl.addEventListener('focusin', onFocusIn)

    return () => {
      hostEl.removeEventListener('focusin', onFocusIn)
      linkProvider.dispose()
      md.dispose()
      mdRef.current = null
      ro.disconnect()
      offData()
      offExit()
      input.dispose()
      resize.dispose()
      t.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ptyId])

  // Settings changes apply live to open terminals (scrollback: xterm trims/extends the buffer).
  useEffect(() => {
    const t = term.current
    if (!t) return
    t.options.fontSize = fontSize
    t.options.scrollback = scrollback
    t.options.cursorBlink = cursorBlink
    t.options.fontFamily = fontFamily
    t.options.lineHeight = lineHeightPct / 100
    t.options.letterSpacing = letterSpacing
    t.options.theme = xtermTheme(terminalTheme, appTheme)
    t.options.minimumContrastRatio = minimumContrastRatio
    if (host.current && host.current.offsetParent !== null) fitNow.current()
  }, [fontSize, scrollback, cursorBlink, fontFamily, lineHeightPct, letterSpacing, terminalTheme, appTheme, readingWidthCols, minimumContrastRatio])

  // Markdown styling follows the setting and the theme (light themes need darker colours); all live.
  useEffect(() => {
    const md = mdRef.current
    if (!md) return
    md.setPalette(resolveTerminalTheme(terminalTheme, appTheme).light ? LIGHT_PALETTE : DARK_PALETTE)
    md.setEnabled(markdownStyling)
  }, [markdownStyling, terminalTheme, appTheme])

  useEffect(() => {
    if (!visible) return
    // Wait a frame so the container has its real size after display:none -> block.
    // Also re-runs when the pane changes (single <-> split): refit, then tell the pty its new size.
    const raf = requestAnimationFrame(() => {
      fitNow.current()
      if (focusedRef.current) term.current?.focus()
      if (term.current) window.api.pty.resize(ptyId, term.current.cols, term.current.rows)
    })
    return () => cancelAnimationFrame(raf)
  }, [visible, ptyId, layoutKey])

  // Moving focus between split panes (sidebar click, tab, shortcut) focuses the newly current terminal.
  useEffect(() => {
    if (visible && focused) term.current?.focus()
  }, [focused, visible])

  return <div ref={host} className="term" data-visible={visible} data-focused={visible && focused} data-pty={ptyId} style={{ ...rect, display: visible ? 'block' : 'none', background: resolveTerminalTheme(terminalTheme, appTheme).background, ['--term-bg' as string]: resolveTerminalTheme(terminalTheme, appTheme).background }} />
}
