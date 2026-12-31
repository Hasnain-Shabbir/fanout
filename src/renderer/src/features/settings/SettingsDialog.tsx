import { APP_THEMES } from '@shared/appThemes'
import { APP_ACTIONS, comboFromEvent, effectiveBindings, isModifierOnly } from '@shared/keybindings'
import { CONTRAST_RATIO, NUMBER_LIMITS, READING_WIDTH, sanitizeSettings } from '@shared/settingsValidation'
import { TERMINAL_THEMES } from '@shared/terminalThemes'
import type { ToolStatus } from '@shared/tools'
import type { Settings } from '@shared/types'
import { ArrowLeft } from 'lucide-react'
import { useRef, useState } from 'react'
import { errMsg } from '../../app/helpers'
import { Ico } from '../../components/ui/primitives'
import { fromDraft, parseJsonObject, toDraft } from './draft'
import { NotifyControls } from './NotifyControls'
import type { Draft } from './draft'

export function SettingsDialog({ settings, tools, onRecheck, onClose, onSaved }: {
  settings: Settings
  tools: ToolStatus[] | null
  onRecheck: () => Promise<ToolStatus[] | null>
  onClose: () => void
  onSaved: (s: Settings) => void
}) {
  const [d, setD] = useState<Draft>(() => toDraft(settings))
  const [serverError, setServerError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [update, setUpdate] = useState<{ text: string; available: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const errors = sanitizeSettings(fromDraft(d), settings).errors
  const set = (k: keyof Draft, v: string) => { setD((x) => ({ ...x, [k]: v })); setSaved(null) }
  /** One click to the settings that read best: bigger text, roomier lines, soft theme. Still needs Save like any edit. */
  const applyReadable = () => { setD((x) => ({ ...x, fontSize: '14', lineHeightPct: '125', letterSpacing: '0', terminalTheme: 'reading', readingWidthCols: '110', minimumContrastRatio: '4.5', markdownStyling: 'true', fontFamily: '"SF Mono", Menlo, Monaco, monospace' })); setSaved(null) }
  const bool = (k: 'autoStartClaude' | 'reopenOnLaunch' | 'notifyEnabled' | 'stopAtLimit' | 'updateCheck' | 'cursorBlink' | 'copyClean' | 'markdownStyling' | 'editorWordWrap' | 'editorAutoSave') => (
    <input type="checkbox" checked={d[k] === 'true'} onChange={(e) => set(k, String(e.target.checked))} data-testid={`set-${k}`} />
  )
  const numField = (k: keyof typeof NUMBER_LIMITS, label: string, hint: string) => (
    <label>{label}
      <input inputMode="numeric" value={d[k]} onChange={(e) => set(k, e.target.value)} data-testid={`set-${k}`} />
      <small>{errors[k] ?? `${NUMBER_LIMITS[k].min}–${NUMBER_LIMITS[k].max}. ${hint}`}</small>
    </label>
  )

  const save = async () => {
    setBusy(true)
    setServerError(null)
    try {
      const next = await window.api.saveSettings(fromDraft(d))
      onSaved(next)
      setD(toDraft(next)) // shows clamped values
      setSaved('Saved.')
    } catch (e) {
      setServerError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const hasErrors = Object.keys(errors).length > 0

  const sections: { id: string; label: string }[] = [
    { id: 'claude', label: 'Claude' },
    { id: 'editor', label: 'Editor and worktrees' },
    { id: 'terminal', label: 'Terminal and theme' },
    { id: 'keyboard', label: 'Keyboard' },
    { id: 'status', label: 'Status and notifications' },
    { id: 'tools', label: 'Tools' },
    { id: 'updates', label: 'Updates' }
  ]
  const [section, setSection] = useState('claude')
  const scroller = useRef<HTMLDivElement>(null)
  const goTo = (id: string) => {
    setSection(id)
    document.getElementById(`set-sec-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  // Highlight the section nearest the top while scrolling (no timers: the scroll event only).
  const onScroll = () => {
    const box = scroller.current
    if (!box) return
    let cur = sections[0].id
    for (const sec of sections) {
      const el = document.getElementById(`set-sec-${sec.id}`)
      if (el && el.offsetTop - box.offsetTop <= box.scrollTop + 60) cur = sec.id
    }
    setSection(cur)
  }

  return (
    <div className="settings-page" data-testid="settings-dialog" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="settings-head">
        <button type="button" className="settings-back" data-testid="settings-back" onClick={onClose}><Ico as={ArrowLeft} size={14} /> Back</button>
        <h3>Settings</h3>
        {saved && <span className="saved" data-testid="settings-saved">{saved}</span>}
      </div>
      <div className="settings-body">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map((x) => (
            <button type="button" key={x.id} className={section === x.id ? 'on' : ''} data-testid={`settings-nav-${x.id}`} onClick={() => goTo(x.id)}>{x.label}</button>
          ))}
        </nav>
        <div className="settings-scroll" ref={scroller} onScroll={onScroll}>
      <form className="modal settings-content" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <fieldset id="set-sec-claude">
          <legend>Claude</legend>
          <label><span className="inline">{bool('autoStartClaude')} Start claude automatically when a worktree is opened</span>
            <small>Applies to new terminals. New session / Resume / Continue always start claude.</small></label>
          <label><span className="inline">{bool('reopenOnLaunch')} Reopen my tabs and splits when Fanout starts</span>
            <small>Claude sessions and chats resume their conversation; shells start fresh. Applies from the next launch.</small></label>
          <label>Extra claude arguments (one per line)
            <textarea rows={3} value={d.claudeArgs} onChange={(e) => set('claudeArgs', e.target.value)} placeholder={'--model\nopus'} data-testid="set-claudeArgs" />
            <small>{errors.claudeArgs ?? 'Applies to new terminals. Each line is one argument, passed quoted (no shell syntax).'}</small>
          </label>
          <label>Name of your default login (~/.claude)
            <input value={d.defaultAccountName} onChange={(e) => set('defaultAccountName', e.target.value)} placeholder="Work" data-testid="set-defaultAccountName" />
            <small>{errors.defaultAccountName ?? 'Shown in the account badge, once you add a second account.'}</small>
          </label>
          <label>Other Claude accounts (one per line: Name = folder)
            <textarea rows={3} value={d.claudeAccounts} onChange={(e) => set('claudeAccounts', e.target.value)} placeholder="Personal = ~/.claude-personal" spellCheck={false} data-testid="set-claudeAccounts" />
            <small>{errors.claudeAccounts ?? 'Each folder keeps its own login, connectors and history. Choose an account per project in Project settings. A new folder asks you to /login the first time.'}</small>
          </label>
        </fieldset>

        <fieldset id="set-sec-editor">
          <legend>Editor and worktrees</legend>
          <label>Editor command
            <input value={d.editorCmd} onChange={(e) => set('editorCmd', e.target.value)} placeholder="code" data-testid="set-editorCmd" />
            <small>{errors.editorCmd ?? 'code, code-insiders or cursor. Looked up in your login shell. Applies immediately.'}</small>
          </label>
          <label>Open file links from the terminal in
            <select value={d.fileLinks} onChange={(e) => set('fileLinks', e.target.value)} data-testid="set-fileLinks">
              <option value="fanout">Fanout (Files tab beside the terminal)</option>
              <option value="editor">The editor above</option>
            </select>
            <small>{errors.fileLinks ?? '⇧-click opens the other one. Applies live.'}</small>
          </label>
          <label>Worktree folder
            <input value={d.worktreeBaseDir} onChange={(e) => set('worktreeBaseDir', e.target.value)} placeholder="(default: ../<repo>-worktrees)" data-testid="set-worktreeBaseDir" />
            <small>{errors.worktreeBaseDir ?? 'Absolute path, outside the repo. Applies to the next worktree you create.'}</small>
          </label>
        </fieldset>

        <fieldset id="set-sec-terminal">
          <legend>Terminal and theme</legend>
          <button type="button" onClick={applyReadable} data-testid="set-readable">Use readable preset</button>
          <small>Font 14, line height 125%, Reading theme, 110-column width, contrast 4.5, markdown colouring. Fill in the fields below; Save to apply. For formatted PR text use the Reply tab.</small>
          <div className="grid2">
            {numField('fontSize', 'Font size', 'Applies live.')}
            {numField('scrollback', 'Scrollback (lines)', 'Applies live (lowering trims old lines).')}
            {numField('lineHeightPct', 'Line height (%)', 'Applies live. 100 = tight, 115–130 reads easier.')}
            {numField('letterSpacing', 'Letter spacing (px)', 'Applies live.')}
          </div>
          <label>Font
            <input value={d.fontFamily} onChange={(e) => set('fontFamily', e.target.value)} data-testid="set-fontFamily" spellCheck={false} />
            <small>{errors.fontFamily ?? 'Comma-separated font names; the first installed one is used. Applies live.'}</small>
          </label>
          <label>App theme
            <select value={d.appTheme} onChange={(e) => set('appTheme', e.target.value)} data-testid="set-appTheme">
              {Object.entries(APP_THEMES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
            </select>
            <small>{errors.appTheme ?? 'Colours the whole app, the code in diffs and the terminal. Applies live.'}</small>
          </label>
          <label>Terminal theme
            <select value={d.terminalTheme} onChange={(e) => set('terminalTheme', e.target.value)} data-testid="set-terminalTheme">
              {Object.entries(TERMINAL_THEMES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
            </select>
            <small>{errors.terminalTheme ?? 'The default follows the app theme; pick another to override it. Applies live.'}</small>
          </label>
          <div className="grid2">
            <label>Reading width (columns)
              <input inputMode="numeric" value={d.readingWidthCols} onChange={(e) => set('readingWidthCols', e.target.value)} data-testid="set-readingWidthCols" />
              <small>{errors.readingWidthCols ?? `0 = off (full width), else ${READING_WIDTH.min}–${READING_WIDTH.max}. Caps and centres the text; Claude re-wraps to fit. Applies live.`}</small>
            </label>
            <label>Minimum contrast
              <input inputMode="decimal" value={d.minimumContrastRatio} onChange={(e) => set('minimumContrastRatio', e.target.value)} data-testid="set-minimumContrastRatio" />
              <small>{errors.minimumContrastRatio ?? `1 = off, up to ${CONTRAST_RATIO.max}. 4.5 lifts dim grey text to a readable level. Applies live.`}</small>
            </label>
          </div>
          <label><span className="inline">{bool('markdownStyling')} Colour markdown and diffs in Claude's output</span><small>Applies live, Claude terminals only. Leftover markdown (## headings, **bold**, `code`) and ```diff blocks get colour, and code blocks get a copy button. Colour only: no text is changed or sent anywhere.</small></label>
          <label><span className="inline">{bool('cursorBlink')} Blinking cursor</span><small>Applies live. Costs idle CPU (~7% per visible terminal).</small></label>
          <label><span className="inline">{bool('copyClean')} Copy clean by default</span><small>Applies live. ⌘C unwraps lines and removes the indent and borders (code blocks are kept). ⌘⇧C always copies clean.</small></label>
          <label><span className="inline">{bool('editorWordWrap')} Wrap long lines in the file editor</span><small>Applies live. ⌥Z in the editor switches it too.</small></label>
          <label><span className="inline">{bool('editorAutoSave')} Auto save in the file editor</span><small>Applies live. Saves a second after you stop typing. A file that changed on disk is never overwritten.</small></label>
        </fieldset>

        <fieldset id="set-sec-keyboard">
          <legend>Keyboard</legend>
          <small>App shortcuts. Click a field and press the new keys (must include ⌘). Backspace resets it. Applies live; the app menu keeps showing the defaults.</small>
          <div className="keys-grid" data-testid="keybindings">
            {APP_ACTIONS.map((a) => {
              const over = parseJsonObject(d.keybindings)
              const cur = effectiveBindings(over)[a.id]
              return (
                <div className="key-row" key={a.id}>
                  <span>{a.label}</span>
                  <input
                    readOnly
                    data-keyrec
                    data-testid={`key-${a.id}`}
                    className={cur !== a.combo ? 'changed' : ''}
                    value={cur}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab') return
                      e.preventDefault()
                      e.stopPropagation()
                      if (isModifierOnly(e.code)) return
                      const next = { ...over }
                      if (e.key === 'Backspace' || e.key === 'Delete') delete next[a.id]
                      else if (e.key === 'Escape') return void e.currentTarget.blur()
                      else {
                        const c = comboFromEvent(e.nativeEvent)
                        if (!c) return
                        if (c === a.combo) delete next[a.id]
                        else next[a.id] = c
                      }
                      set('keybindings', JSON.stringify(next))
                    }}
                  />
                  <button type="button" className="mini" disabled={cur === a.combo} onClick={() => { const n = { ...over }; delete n[a.id]; set('keybindings', JSON.stringify(n)) }}>Reset</button>
                </div>
              )
            })}
          </div>
          {errors.keybindings && <small className="err-text" data-testid="keybindings-error">{errors.keybindings}</small>}
          <label>Terminal keys
            <textarea rows={5} spellCheck={false} value={d.terminalKeys} onChange={(e) => set('terminalKeys', e.target.value)} data-testid="set-terminalKeys" />
            <small className={errors.terminalKeys ? 'err-text' : ''}>{errors.terminalKeys ?? 'One per line: Combo = text typed into the terminal. Escapes: \\x1b (Esc), \\r, \\n, \\t. Example: Shift+Enter = \\x1b\\r (newline in Claude). Applies live.'}</small>
          </label>
        </fieldset>

        <fieldset id="set-sec-status">
          <legend>Status and notifications</legend>
          <div className="grid2">
            {numField('statusQuietMs', 'Quiet before "not working" (ms)', 'Applies live.')}
            {numField('statusMinWorkMs', 'Min work for "finished" (ms)', 'Applies live.')}
            {numField('statusEchoMs', 'Echo window (ms)', 'Applies live.')}
            {numField('gitPollMs', 'Git refresh interval (ms)', 'Applies live. Never faster than 5 s.')}
          </div>
          <label><span className="inline">{bool('stopAtLimit')} Stop sessions at the plan limit</span><small>Applies live. At 98% of the session or weekly limit, working sessions are interrupted (and stay open), so work does not spill into paid extra usage. You are alerted either way.</small></label>
          <label><span className="inline">{bool('notifyEnabled')} macOS notifications</span><small>Applies live.</small></label>
          <NotifyControls sounds={parseJsonObject(d.notifySounds)} onSounds={(v) => set('notifySounds', JSON.stringify(v))} error={errors.notifySounds} />
        </fieldset>

        <fieldset id="set-sec-tools" data-testid="tools-check">
          <legend>Tools</legend>
          {!tools && <div className="hint tight">Checking…</div>}
          {tools?.map((t) => (
            <div key={t.id} className={`tool ${t.found ? 'ok' : 'missing'}`} data-tool={t.id} data-found={t.found}>
              <b>{t.found ? '✓' : '✗'} {t.label}</b> <span className="path">{t.found ? t.path : t.advice}</span>
            </div>
          ))}
          <button type="button" disabled={checking} onClick={() => { setChecking(true); void onRecheck().finally(() => setChecking(false)) }}>{checking ? 'Checking…' : 'Check tools'}</button>
        </fieldset>

        <fieldset id="set-sec-updates" data-testid="updates">
          <legend>Updates</legend>
          <label><span className="inline">{bool('updateCheck')} Check for updates once a day</span>
            <small>Off by default, applies live. It sends one request to api.github.com asking for the latest release: no identifier and no usage data, and nothing is downloaded. You install a new version yourself.</small>
          </label>
          <div className="row">
            <button type="button" data-testid="update-check" onClick={() => { setUpdate({ text: 'Checking…', available: false }); void window.api.updateCheck().then((r) => setUpdate(r.status === 'available' ? { text: `Version ${r.latest} is available.`, available: true } : r.status === 'current' ? { text: `You are up to date (latest is ${r.latest}).`, available: false } : { text: `Could not check: ${r.error}`, available: false }), (e) => setUpdate({ text: errMsg(e), available: false })) }}>Check now</button>
            {update?.available && <button type="button" data-testid="update-open" onClick={() => void window.api.updateOpenReleases().catch(() => undefined)}>Open the releases page</button>}
          </div>
          {update && <div className="hint tight" data-testid="update-result">{update.text}</div>}
        </fieldset>

        {serverError && <pre className="err">{serverError}</pre>}
        <div className="row settings-foot">
          <button type="button" onClick={onClose}>Close</button>
          <button type="submit" className="primary" disabled={busy || hasErrors} data-testid="settings-save">Save</button>
        </div>
      </form>
        </div>
      </div>
    </div>
  )
}
