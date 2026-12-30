import type { SearchFile } from '@shared/search'
import { ChevronRight, X } from 'lucide-react'
import { useState } from 'react'
import { FileTypeIcon } from '../../components/ui/MaterialIcon'
import { Ico, IconButton } from '../../components/ui/primitives'

export function SearchResults({ files, onOpen, onDismiss }: { files: SearchFile[]; onOpen: (path: string, line: number) => void; onDismiss: (path: string) => void }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  return (
    <div className="search-results">
      {files.map((f) => {
        const slash = f.path.lastIndexOf('/')
        const name = f.path.slice(slash + 1)
        return (
          <div key={f.path} data-testid="search-file" data-path={f.path}>
            <div className="search-file" title={f.path} role="button" tabIndex={0} aria-expanded={!closed[f.path]} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.click()} onClick={() => setClosed((c) => ({ ...c, [f.path]: !c[f.path] }))}>
              <Ico as={ChevronRight} size={11} className={`chev ${closed[f.path] ? '' : 'open'}`} />
              <FileTypeIcon name={name} size={14} />
              <span className="search-name">{name}</span>
              <span className="search-dir">{f.path.slice(0, Math.max(0, slash))}</span>
              <span className="search-count">{f.count}</span>
              <IconButton icon={X} size={12} title="Leave this file out" testid="search-dismiss" onClick={(e) => { e.stopPropagation(); onDismiss(f.path) }} />
            </div>
            {!closed[f.path] &&
              f.matches.map((m, i) => (
                <button key={i} type="button" className="search-match" data-testid="search-match" title={`Line ${m.line}`} onClick={() => onOpen(f.path, m.line)}>
                  {m.before}
                  {m.to === undefined ? <mark>{m.hit}</mark> : (
                    <>
                      <del>{m.hit}</del>
                      {m.to && <ins>{m.to}</ins>}
                    </>
                  )}
                  {m.after}
                </button>
              ))}
            {!closed[f.path] && f.count > f.matches.length && <div className="search-more">{f.count - f.matches.length} more in this file</div>}
          </div>
        )
      })}
    </div>
  )
}
