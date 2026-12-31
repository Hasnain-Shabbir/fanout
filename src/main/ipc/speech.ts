import { ctx } from '../app/state'
import { handle } from './handle'

/** The chat's mic button. Takes only a chat id; the helper and its arguments are fixed in main. */
export function registerSpeech(): void {
  handle('speech:available', () => ctx.dictation.available())
  handle('speech:start', (chatId: string) => {
    if (!ctx.chats.has(chatId)) throw new Error('That chat is no longer open')
    ctx.dictation.start(chatId)
  })
  handle('speech:stop', (chatId: string) => ctx.dictation.stop(chatId))
  handle('speech:cancel', (chatId: string) => ctx.dictation.cancel(chatId))
}
