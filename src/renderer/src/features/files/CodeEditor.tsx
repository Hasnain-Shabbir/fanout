import { useEffect, useRef } from 'react'
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, highlightSpecialChars, rectangularSelection } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { HighlightStyle, bracketMatching, foldGutter, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { gotoLine, highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { tags as t } from '@lezer/highlight'
import { editorLangFor } from '../../lib/editorLang'
import { languageExt } from './editorLanguages'

/** Colours come only from the app theme's CSS variables, so every app theme (One Dark Pro included) restyles the editor. */
const theme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--bg)', color: 'var(--text-2)', fontSize: '13px' },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
    '.cm-content': { caretColor: 'var(--accent)', padding: '8px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-gutters': { backgroundColor: 'var(--bg)', color: 'var(--faint)', border: 'none' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--text-2)' },
    '.cm-activeLine': { backgroundColor: 'var(--hover)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--accent-bg)' },
    '.cm-selectionMatch': { backgroundColor: 'var(--accent-bg)' },
    '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--accent-bg)', outline: '1px solid var(--line-2)' },
    '.cm-foldPlaceholder': { backgroundColor: 'var(--raised)', border: '1px solid var(--line-2)', color: 'var(--dim)' },
    '.cm-panels': { backgroundColor: 'var(--panel)', color: 'var(--text-2)' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--line)' },
    '.cm-searchMatch': { backgroundColor: 'var(--accent-bg)', outline: '1px solid var(--accent)' },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--diff-hunk-bg)' },
    '.cm-textfield': { backgroundColor: 'var(--field)', color: 'var(--text)', border: '1px solid var(--line-2)' },
    '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--raised)', color: 'var(--text-2)', border: '1px solid var(--line-2)' }
  },
  { dark: true }
)

const highlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword], color: 'var(--tk-kw)' },
    { tag: [t.typeName, t.className, t.namespace], color: 'var(--tk-type)' },
    { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--tk-fn)' },
    { tag: [t.string, t.special(t.string), t.inserted], color: 'var(--tk-str)' },
    { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--tk-num)' },
    { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--tk-cm)', fontStyle: 'italic' },
    { tag: [t.variableName, t.propertyName, t.attributeName, t.labelName], color: 'var(--tk-var)' },
    { tag: [t.regexp, t.escape], color: 'var(--tk-re)' },
    { tag: [t.tagName, t.heading], color: 'var(--tk-kw)' },
    { tag: [t.meta, t.processingInstruction, t.link, t.url], color: 'var(--tk-meta)' },
    { tag: t.strong, fontWeight: 'bold' },
    { tag: t.emphasis, fontStyle: 'italic' }
  ])
)

interface Props {
  /** Identity of the document: a new path rebuilds the editor state (undo history stays per mounted editor). */
  path: string
  value: string
  readOnly?: boolean
  wrap?: boolean
  onToggleWrap?: () => void
  onChange: (value: string) => void
  onSave: () => void
  /** Put the cursor on this 1-based line, centred. A new object = a new request. */
  goto?: { line: number; n: number } | null
}

/**
 * CodeMirror 6 wrapper: one controlled document. `value` changes that did not come from typing (a reload from disk, another
 * file) replace the document; typing reports through `onChange`. Cmd/Ctrl+S calls `onSave`.
 */
export function CodeEditor({ path, value, readOnly, wrap, onToggleWrap, onChange, onSave, goto }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const cb = useRef({ onChange, onSave, onToggleWrap })
  cb.current = { onChange, onSave, onToggleWrap }
  const wrapping = useRef(new Compartment())
  const lang = useRef(new Compartment())
  const ro = useRef(new Compartment())

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(), drawSelection(), indentOnInput(), bracketMatching(), closeBrackets(),
          // As in VS Code: ⌥-click adds a cursor, ⇧⌥-drag selects a column.
          EditorState.allowMultipleSelections.of(true), EditorView.clickAddsSelectionRange.of((e) => e.altKey && !e.shiftKey), rectangularSelection({ eventFilter: (e) => e.altKey && e.shiftKey }),
          wrapping.current.of(wrap ? EditorView.lineWrapping : []),
          highlightActiveLine(), highlightSelectionMatches(), theme, highlight,
          keymap.of([
            { key: 'Mod-s', preventDefault: true, run: () => (cb.current.onSave(), true) },
            { key: 'Alt-z', preventDefault: true, run: () => (cb.current.onToggleWrap?.(), true) },
            { key: 'Ctrl-g', preventDefault: true, run: gotoLine },
            indentWithTab, ...closeBracketsKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap
          ]),
          lang.current.of(languageExt(editorLangFor(path))),
          ro.current.of(EditorState.readOnly.of(!!readOnly)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) cb.current.onChange(u.state.doc.toString())
          })
        ]
      })
    })
    view.current = v
    return () => {
      v.destroy()
      view.current = null
    }
    // One editor per mounted component; document and language are synced by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value, path])

  useEffect(() => {
    view.current?.dispatch({ effects: wrapping.current.reconfigure(wrap ? EditorView.lineWrapping : []) })
  }, [wrap])

  useEffect(() => {
    view.current?.dispatch({ effects: [lang.current.reconfigure(languageExt(editorLangFor(path))), ro.current.reconfigure(EditorState.readOnly.of(!!readOnly))] })
  }, [path, readOnly])

  useEffect(() => {
    const v = view.current
    if (!v || !goto) return
    const line = v.state.doc.line(Math.min(Math.max(1, goto.line), v.state.doc.lines))
    v.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) })
    v.focus()
  }, [goto, value])

  return <div ref={host} className="code-editor" data-testid="code-editor" />
}
