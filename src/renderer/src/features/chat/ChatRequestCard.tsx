import type { ChatAnswer, ChatQuestion, ChatRequest } from '@shared/chat'
import { useState } from 'react'
import { Markdown } from '../../components/ui/Markdown'
import { ToolDetail } from './ChatItems'

function Questions({ questions, onAnswer }: { questions: ChatQuestion[]; onAnswer: (a: ChatAnswer) => void }) {
  const [picked, setPicked] = useState<Record<number, string[]>>({})
  const [other, setOther] = useState<Record<number, string>>({})
  const answerOf = (q: ChatQuestion, i: number) => {
    const typed = other[i]?.trim()
    const chosen = picked[i] ?? []
    return (q.multiSelect ? [...chosen, ...(typed ? [typed] : [])] : typed ? [typed] : chosen).join(', ')
  }
  const pick = (q: ChatQuestion, i: number, label: string) => {
    if (!q.multiSelect) setOther((o) => ({ ...o, [i]: '' }))
    setPicked((p) => {
      const cur = p[i] ?? []
      return { ...p, [i]: !q.multiSelect ? [label] : cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label] }
    })
  }
  const complete = questions.every((q, i) => answerOf(q, i))
  return (
    <>
      {questions.map((q, i) => (
        <fieldset key={i} className="chat-question">
          <legend>{q.question}</legend>
          {q.options.map((o) => {
            const on = (picked[i] ?? []).includes(o.label) && (q.multiSelect || !other[i]?.trim())
            return (
              <button key={o.label} type="button" className={`chat-option ${on ? 'on' : ''}`} aria-pressed={on} data-testid="chat-option" onClick={() => pick(q, i, o.label)}>
                <b>{o.label}</b>
                {o.description && <span>{o.description}</span>}
              </button>
            )
          })}
          <input aria-label={`Other answer: ${q.question}`} placeholder="Other…" value={other[i] ?? ''} onChange={(e) => setOther((o) => ({ ...o, [i]: e.target.value }))} />
        </fieldset>
      ))}
      <div className="chat-card-actions">
        <button type="button" className="primary" disabled={!complete} data-testid="chat-submit-answers" onClick={() => onAnswer({ behavior: 'allow', answers: Object.fromEntries(questions.map((q, i) => [q.question, answerOf(q, i)])) })}>
          Answer
        </button>
        <button type="button" onClick={() => onAnswer({ behavior: 'deny' })}>Skip</button>
      </div>
    </>
  )
}

/** What Claude is waiting on: a permission or its questions. */
export function ChatRequestCard({ request, onAnswer }: { request: ChatRequest; onAnswer: (a: ChatAnswer) => void }) {
  const plan = request.toolName === 'ExitPlanMode' && request.detail?.kind === 'text' ? request.detail.text : null
  return (
    <div className="chat-card" data-testid="chat-request">
      {request.questions ? (
        <Questions questions={request.questions} onAnswer={onAnswer} />
      ) : (
        <>
          <div className="chat-card-title">
            {plan !== null ? <b>{request.summary}</b> : <>Allow <b>{request.toolName}</b>?<span className="chat-tool-sum">{request.summary}</span></>}
          </div>
          {plan !== null ? <div className="md"><Markdown text={plan} /></div> : request.detail && <ToolDetail detail={request.detail} />}
          <div className="chat-card-actions">
            <button type="button" className="primary" data-testid="chat-allow" onClick={() => onAnswer({ behavior: 'allow' })}>{plan !== null ? 'Approve plan' : 'Allow'}</button>
            {request.always && <button type="button" data-testid="chat-allow-always" title="Saved for every chat of this project. Remove it in the project's settings." onClick={() => onAnswer({ behavior: 'always' })}>{request.always}</button>}
            <button type="button" data-testid="chat-deny" onClick={() => onAnswer({ behavior: 'deny' })}>{plan !== null ? 'Keep planning' : 'Deny'}</button>
          </div>
        </>
      )}
    </div>
  )
}
