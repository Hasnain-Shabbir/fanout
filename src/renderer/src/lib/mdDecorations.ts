import type { IBufferLine, IDecoration, IDisposable, IMarker, Terminal } from '@xterm/xterm'
import { blockFrom, blockText, DARK_PALETTE, styleLines, type Palette, type SpanKind } from './mdStyle'

/**
 * Applies `mdStyle` results to an xterm as decorations (colours only). It never writes to the terminal or the pty and
 * never changes a character, so Claude's own redraws are unaffected. Work is bounded: only the last WINDOW lines are
 * looked at, and a pass runs ~120 ms after output arrives (no timer while the terminal is idle). Text is never logged.
 */

const WINDOW = 300
/** Lines at the top of a sliding window are left alone: their fence context may have scrolled out of the window. */
const MARGIN = 60
const DEBOUNCE_MS = 120

interface Entry {
  marker: IMarker
  text: string
  decos: IDecoration[]
}

const ASCII = /^[\x20-\x7e]*$/

/** Line text plus, for each string index, the terminal cell it starts in (they differ with wide characters). */
function readLine(line: IBufferLine | undefined): { text: string; cell: number[] | null } {
  if (!line) return { text: '', cell: null }
  const quick = line.translateToString(true)
  if (ASCII.test(quick)) return { text: quick, cell: null }
  let text = ''
  const cell: number[] = []
  for (let x = 0; x < line.length; x++) {
    const c = line.getCell(x)
    if (!c) break
    if (c.getWidth() === 0) continue
    const ch = c.getChars() || ' '
    for (let k = 0; k < ch.length; k++) cell.push(x)
    text += ch
  }
  const trimmed = text.replace(/\s+$/, '')
  return { text: trimmed, cell: cell.slice(0, trimmed.length) }
}

export interface MarkdownStyling {
  setEnabled(on: boolean): void
  setPalette(p: Palette): void
  dispose(): void
}

export function attachMarkdownStyling(t: Terminal, onCopy: (text: string) => void): MarkdownStyling {
  let enabled = false
  let palette: Palette = DARK_PALETTE
  let timer: number | undefined
  let entries: Entry[] = []
  const subs: IDisposable[] = []

  const disposeEntry = (e: Entry) => {
    for (const d of e.decos) d.dispose()
    e.marker.dispose()
  }
  const disposeAll = () => {
    for (const e of entries) disposeEntry(e)
    entries = []
  }

  const copyBlockAt = (markerLine: number): string => {
    const buf = t.buffer.active
    const rows: string[] = []
    for (let y = markerLine; y < buf.length && rows.length < 2000; y++) rows.push(readLine(buf.getLine(y)).text)
    return blockText(blockFrom(rows)) // re-read at click time, so a block that finished streaming is complete
  }

  const addCopyButton = (marker: IMarker, p: Palette): IDecoration | undefined => {
    const width = 8
    const deco = t.registerDecoration({ marker, x: Math.max(0, t.cols - width - 1), width })
    deco?.onRender((el) => {
      if (el.dataset.wt) return
      el.dataset.wt = '1'
      el.textContent = '⧉ copy'
      Object.assign(el.style, {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '11px',
        borderRadius: '4px',
        cursor: 'pointer',
        pointerEvents: 'auto',
        background: p.addBg,
        color: p.heading,
        userSelect: 'none'
      })
      el.title = 'Copy this block'
      el.addEventListener('mousedown', (e) => e.preventDefault()) // keep keyboard focus in the terminal
      el.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        if (marker.isDisposed) return
        onCopy(copyBlockAt(marker.line))
        el.textContent = '✓ copied'
        window.setTimeout(() => {
          if (el.isConnected) el.textContent = '⧉ copy'
        }, 1200)
      })
    })
    return deco
  }

  const run = () => {
    timer = undefined
    if (!enabled) return
    const buf = t.buffer.active
    const total = buf.length
    const start = Math.max(0, total - WINDOW)
    const reads = []
    for (let y = start; y < total; y++) reads.push(readLine(buf.getLine(y)))
    const styles = styleLines(reads.map((r) => r.text))

    entries = entries.filter((e) => !e.marker.isDisposed && e.marker.line >= 0)
    const byLine = new Map(entries.map((e) => [e.marker.line, e]))
    const editFrom = start === 0 ? 0 : MARGIN
    const cursorAbs = buf.baseY + buf.cursorY

    for (let i = editFrom; i < reads.length; i++) {
      const y = start + i
      const { text, cell } = reads[i]
      const st = styles[i]
      const has = st.spans.length > 0 || !!st.fill || !!st.fence?.open
      const prev = byLine.get(y)
      if (prev && has && prev.text === text) continue
      if (prev) {
        disposeEntry(prev)
        entries = entries.filter((e) => e !== prev)
      }
      if (!has) continue
      const marker = t.registerMarker(y - cursorAbs)
      if (!marker) continue
      const decos: IDecoration[] = []
      const push = (d: IDecoration | undefined) => d && decos.push(d)
      if (st.fill) {
        push(t.registerDecoration({ marker, x: 0, width: t.cols, backgroundColor: st.fill === 'add' ? palette.addBg : palette.delBg, foregroundColor: st.fill === 'add' ? palette.addFg : palette.delFg }))
      }
      for (const s of st.spans) {
        const x = cell ? (cell[s.start] ?? s.start) : s.start
        const xEnd = cell ? (cell[s.end - 1] ?? s.end - 1) + 1 : s.end
        if (xEnd <= x) continue
        push(t.registerDecoration({ marker, x, width: xEnd - x, foregroundColor: palette[s.kind as SpanKind], ...(s.kind === 'code' ? { backgroundColor: palette.codeBg } : {}) }))
      }
      if (st.fence?.open) push(addCopyButton(marker, palette))
      entries.push({ marker, text, decos })
    }
  }

  const schedule = () => {
    if (!enabled || timer !== undefined) return
    timer = window.setTimeout(run, DEBOUNCE_MS)
  }
  const reset = () => {
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
    disposeAll()
    if (enabled) schedule()
  }

  subs.push(t.onWriteParsed(schedule))
  subs.push(t.onResize(reset)) // columns changed: wrapped lines and the copy button position are stale

  return {
    setEnabled(on) {
      if (on === enabled) return
      enabled = on
      reset()
    },
    setPalette(p) {
      palette = p
      reset()
    },
    dispose() {
      enabled = false
      if (timer !== undefined) window.clearTimeout(timer)
      timer = undefined
      for (const s of subs) s.dispose()
      disposeAll()
    }
  }
}
