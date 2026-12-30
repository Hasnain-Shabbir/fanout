import type { CleanupRow, FileNames } from '@shared/cleanup'

function Files({ label, files }: { label: string; files: FileNames }) {
  if (!files.count) return null
  return (
    <>
      <div className="cl-kind">{files.count} {label}</div>
      <ul className="cl-files">
        {files.names.map((n) => <li key={n}>{n}</li>)}
        {files.count > files.names.length && <li className="cl-more">and {files.count - files.names.length} more</li>}
      </ul>
    </>
  )
}

/** Names everything that will be gone for good. */
export function CleanupConfirm({ rows, label, running }: { rows: CleanupRow[]; label: (r: CleanupRow) => string; running: (r: CleanupRow) => string }) {
  return (
    <div className="cl-list" data-testid="cleanup-confirm">
      {rows.map((r) => {
        const clean = !r.changed.count && !r.untracked.count && !r.ignored.count
        return (
          <section key={r.path} data-testid="cleanup-confirm-item">
            <h4>{label(r)}</h4>
            <div className="path">{r.path}</div>
            {running(r) && <p className="warn">{running(r)} here will be ended.</p>}
            {r.orphaned > 0 && <p className="warn">{r.orphaned} commit(s) are on no branch and will be lost.</p>}
            <Files label="changed file(s), edits lost" files={r.changed} />
            <Files label="untracked file(s), lost" files={r.untracked} />
            <Files label="ignored file(s) or folder(s), lost" files={r.ignored} />
            {clean && <div className="cl-kind">No files of its own: nothing uncommitted is lost.</div>}
          </section>
        )
      })}
    </div>
  )
}
