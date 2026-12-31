import { MAX_PROMPT_CHARS, type ChatMenu, type ChatMode } from '@shared/chat'
import { IMAGE_TYPES, imageSrc, type ChatImage } from '@shared/chatImages'
import { ArrowUp, ImagePlus, Mic, Square, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Ico } from '../../components/ui/primitives'
import { suggestions, type Suggestion } from '../../lib/slashMenu'
import { SlashMenu } from './SlashMenu'
import type { useAttachments } from './useAttachments'
import { useDictation, type Voice } from './useDictation'

const MODE_LABEL: Record<ChatMode, string> = { default: 'Ask before edits', acceptEdits: 'Edit automatically', plan: 'Plan mode' }
const MIC_TITLE: Record<Voice, string> = { off: 'Voice input', starting: 'Starting the microphone…', listening: 'Listening (click or Esc to stop)', stopping: 'Finishing…' }
const NO_MENU: ChatMenu = { commands: [], models: [] }

export function Composer({ chatId, visible, onError, account, mode, working, ended, focused, attachments, loadMenu, onZoom, onMode, onSend, onStop }: {
  chatId: string
  visible: boolean
  onError: (e: unknown) => void
  account: ReactNode
  mode: ChatMode
  working: boolean
  ended: boolean
  focused: boolean
  attachments: ReturnType<typeof useAttachments>
  loadMenu: () => Promise<ChatMenu>
  onZoom: (image: ChatImage) => void
  onMode: (m: ChatMode) => void
  /** Resolves false when the message was not accepted, so the draft stays. */
  onSend: (text: string, images: ChatImage[]) => Promise<boolean>
  onStop: () => void
}) {
  const { images, setImages, add, remove } = attachments
  const [draft, setDraft] = useState('')
  const [menu, setMenu] = useState(NO_MENU)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focused) box.current?.focus()
  }, [focused])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [draft])

  const slash = draft.startsWith('/')
  useEffect(() => {
    if (slash && !ended) loadMenu().then(setMenu, () => setMenu(NO_MENU))
  }, [slash]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (ended || dismissed ? [] : suggestions(draft, menu)), [draft, menu, ended, dismissed])

  const voice = useDictation(chatId, visible && !ended, draft, setDraft, onError)

  const edit = (text: string) => {
    voice.cancel()
    setDraft(text)
    setActive(0)
    setDismissed(false)
  }
  const send = async (value = draft) => {
    const text = value.trim()
    if ((!text && !images.length) || ended) return
    const sent = images
    voice.cancel()
    setDraft('')
    setImages([])
    if (await onSend(text, sent)) return
    setDraft((d) => d || text)
    setImages((now) => (now.length ? now : sent))
  }
  const pick = (s: Suggestion) => (s.insert.trim() === draft.trim() ? void send(s.insert) : edit(s.insert))

  return (
    <div className="chat-composer">
      {rows.length > 0 && <SlashMenu rows={rows} active={active} onHover={setActive} onPick={pick} />}
      {images.length > 0 && (
        <div className="chat-thumbs">
          {images.map((image, i) => (
            <span key={i} className="chat-thumb" data-testid="chat-thumb">
              <button type="button" className="chat-zoom" title="View image" onClick={() => onZoom(image)}>
                <img src={imageSrc(image)} alt={`Attachment ${i + 1}`} />
              </button>
              <button type="button" className="chat-thumb-x" title="Remove image" aria-label="Remove image" onClick={() => remove(i)}>
                <Ico as={X} size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={box}
        rows={1}
        value={draft}
        disabled={ended}
        maxLength={MAX_PROMPT_CHARS}
        data-testid="chat-input"
        aria-label="Message Claude"
        placeholder={ended ? 'This chat has ended.' : 'Message Claude (/ for commands, paste or drop images)'}
        onChange={(e) => edit(e.target.value)}
        onPaste={(e) => {
          const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
          if (!files.length) return
          e.preventDefault()
          void add(files)
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (rows.length) {
            const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
            if (step) {
              e.preventDefault()
              return setActive((i) => (i + step + rows.length) % rows.length)
            }
            if (e.key === 'Escape') return setDismissed(true)
            if (e.key === 'Tab' && !e.shiftKey) {
              e.preventDefault()
              return edit(rows[active].insert)
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              return pick(rows[active])
            }
          }
          if (e.key === 'Escape' && (voice.state === 'starting' || voice.state === 'listening')) return voice.toggle()
          if (e.key === 'Escape' && working) onStop()
          if (e.key !== 'Enter' || e.shiftKey) return
          e.preventDefault()
          void send()
        }}
      />
      <div className="chat-composer-row">
        <button type="button" className="ibtn" title="Attach images" aria-label="Attach images" data-testid="chat-attach" disabled={ended} onClick={() => picker.current?.click()}>
          <Ico as={ImagePlus} size={14} />
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          accept={IMAGE_TYPES.join(',')}
          data-testid="chat-file"
          onChange={(e) => {
            if (e.target.files) void add(e.target.files)
            e.target.value = ''
          }}
        />
        {voice.available && (
          <button type="button" className={`ibtn${voice.state === 'listening' ? ' on' : ''}`} title={MIC_TITLE[voice.state]} aria-label="Voice input" aria-pressed={voice.state === 'listening'} aria-busy={voice.state === 'starting' || voice.state === 'stopping'} data-testid="chat-mic" disabled={ended} onClick={voice.toggle}>
            <Ico as={Mic} size={14} />
          </button>
        )}
        <select value={mode} disabled={ended} aria-label="Permission mode" data-testid="chat-mode" onChange={(e) => onMode(e.target.value as ChatMode)}>
          {Object.entries(MODE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {account}
        <span className="spacer" />
        {working && (
          <button type="button" className="chat-send" title="Stop (Esc)" aria-label="Stop" data-testid="chat-stop" onClick={onStop}>
            <Ico as={Square} size={12} />
          </button>
        )}
        <button type="button" className="chat-send primary" title="Send (Enter)" aria-label="Send" data-testid="chat-send" disabled={ended || (!draft.trim() && !images.length)} onClick={() => void send()}>
          <Ico as={ArrowUp} size={14} />
        </button>
      </div>
    </div>
  )
}
