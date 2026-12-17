import { SOUND_NAMES, type NotifyTestResult } from '@shared/notifications'
import { useEffect, useState } from 'react'
import { errMsg } from '../../app/helpers'

const KINDS = [
  { key: 'needs-input', label: 'Sound when Claude needs you' },
  { key: 'finished', label: 'Sound when Claude finishes' }
] as const

const SETTINGS_HINT = 'Open System Settings → Notifications → Fanout and allow notifications (style Banners or Alerts). Also check that Focus / Do Not Disturb is off.'

function describe(r: NotifyTestResult): string {
  switch (r.result) {
    case 'shown':
      return 'macOS accepted the test notification. If you did not see it, check Focus / Do Not Disturb.'
    case 'failed':
      return `Blocked by macOS: ${r.error}. ${SETTINGS_HINT}`
    case 'no-answer':
      return `macOS did not confirm the notification. If nothing appeared: ${SETTINGS_HINT}`
    case 'unsupported':
      return 'Notifications are not supported on this system.'
  }
}

/** Sound pickers (live after Save) and a "Send test notification" check that shows macOS's reason when it refuses. */
export function NotifyControls({ sounds, onSounds, error }: { sounds: Record<string, string>; onSounds: (v: Record<string, string>) => void; error?: string }) {
  const [result, setResult] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    let live = true
    window.api.notifyLastError().then((e) => live && e && setResult(`The last notification was blocked by macOS: ${e}. ${SETTINGS_HINT}`), () => {})
    return () => {
      live = false
    }
  }, [])

  const test = async () => {
    setTesting(true)
    try {
      setResult(describe(await window.api.notifyTest()))
    } catch (e) {
      setResult(errMsg(e))
    } finally {
      setTesting(false)
    }
  }

  return (
    <>
      <div className="grid2">
        {KINDS.map(({ key, label }) => (
          <label key={key}>{label}
            <span className="inline">
              <select value={sounds[key] ?? 'off'} onChange={(e) => onSounds({ ...sounds, [key]: e.target.value })} data-testid={`set-sound-${key}`}>
                <option value="off">Off</option>
                {SOUND_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <button type="button" disabled={!sounds[key] || sounds[key] === 'off'} onClick={() => void window.api.previewSound(sounds[key])}>Play</button>
            </span>
          </label>
        ))}
      </div>
      <small className={error ? 'err-text' : ''}>{error ?? 'Played by Fanout itself, so they work even when macOS blocks notifications. Not played for the worktree you are looking at. Applies after Save.'}</small>
      <div>
        <button type="button" disabled={testing} onClick={() => void test()} data-testid="notify-test">{testing ? 'Sending…' : 'Send test notification'}</button>
      </div>
      {result && <div className="hint tight" data-testid="notify-test-result">{result}</div>}
    </>
  )
}
