import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Ico } from './primitives'

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'' | 'Copied' | 'Could not copy'>('')
  useEffect(() => {
    if (!state) return
    const timer = setTimeout(() => setState(''), 1500)
    return () => clearTimeout(timer)
  }, [state])
  return (
    <button type="button" className="copy-btn" title={label} aria-label={label} onClick={() => void navigator.clipboard.writeText(text).then(() => setState('Copied'), () => setState('Could not copy'))}>
      <Ico as={state === 'Copied' ? Check : Copy} size={12} />
      {state || 'Copy'}
    </button>
  )
}
