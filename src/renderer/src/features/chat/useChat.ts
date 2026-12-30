import { EMPTY_CHAT, applyChatEvent, type ChatAnswer, type ChatItem, type ChatMode, type ChatRequest } from '@shared/chat'
import type { ChatImage } from '@shared/chatImages'
import { useEffect, useReducer, useRef, useState } from 'react'

/** The state and actions of one chat tab. Nothing is sent by main before the first message, so subscribing on mount is enough. */
export function useChat(chatId: string, onError: (e: unknown) => void, onTurnEnd: () => void, past?: ChatItem[], sessionId?: string) {
  // `past` and `sessionId` only seed a chat opened from History.
  const [chat, dispatch] = useReducer(applyChatEvent, EMPTY_CHAT, (empty) => (past ? { ...empty, items: past, sessionId } : empty))
  const [mode, setMode] = useState<ChatMode>('default')
  const turnEnd = useRef(onTurnEnd)
  turnEnd.current = onTurnEnd
  useEffect(
    () =>
      window.api.chat.onEvent((id, event) => {
        if (id !== chatId) return
        dispatch(event)
        if (event.type === 'mode') setMode(event.mode)
        if (event.type === 'state' && event.state !== 'working') turnEnd.current()
      }),
    [chatId]
  )

  const changeMode = (next: ChatMode) => {
    setMode(next)
    window.api.chat.setMode(chatId, next).catch((e) => {
      setMode(mode)
      onError(e)
    })
  }
  const loadMenu = () => window.api.chat.commands(chatId)
  const send = (text: string, images: ChatImage[]) =>
    window.api.chat.send(chatId, text, images).then(
      () => true,
      (e) => {
        onError(e)
        return false
      }
    )
  const stop = () => void window.api.chat.interrupt(chatId).catch(onError)
  const answer = (request: ChatRequest, a: ChatAnswer) => {
    // Approving a plan takes Claude out of plan mode; keep the selector truthful.
    if (request.toolName === 'ExitPlanMode' && a.behavior !== 'deny') setMode('default')
    window.api.chat.answer(chatId, request.id, a).catch(onError)
  }
  return { chat, mode, changeMode, loadMenu, send, stop, answer }
}
