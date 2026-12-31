import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { DiffStatus } from '@shared/types'
import { Ico, StatusBadge } from '../../components/ui/primitives'
import { FileTypeIcon, FolderTypeIcon } from '../../components/ui/MaterialIcon'
import { parentOf } from '../../lib/fileTree'
import type { TreeOps } from './useTreeOps'

/** Row colour class per status (the name takes the status colour, like VS Code). */
const NAME_CLASS: Record<DiffStatus, string> = { A: 'fs-a', M: 'fs-m', D: 'fs-d', R: 'fs-m', T: 'fs-m', U: 'fs-a' }
const indent = (depth: number) => 8 + depth * 14

/** The inline name box of New file, New folder and Rename. Enter keeps it; Escape or clicking away drops it. */
export function NameRow({ depth, folder, initial, ops }: { depth: number; folder: boolean; initial: string; ops: TreeOps }) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    const dot = initial.lastIndexOf('.')
    ref.current?.setSelectionRange(0, !folder && dot > 0 ? dot : initial.length)
  }, [folder, initial])
  return (
    <div className="fv-row" style={{ paddingLeft: indent(depth) + 16 }}>
      {folder ? <FolderTypeIcon name={value} open={false} size={16} /> : <FileTypeIcon name={value} size={16} />}
      <input
        ref={ref}
        className="fv-name-input"
        data-testid="fv-name-input"
        aria-label={folder ? 'Folder name' : 'File name'}
        spellCheck={false}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={ops.cancel}
        onKeyDown={(e) => {
          if (e.key === 'Enter') ops.commit(value)
          if (e.key === 'Escape') ops.cancel()
        }}
      />
    </div>
  )
}

interface FileRowProps {
  name: string
  path: string
  depth: number
  dirPart?: string
  status?: DiffStatus
  selected: boolean
  ops: TreeOps
  onClick: () => void
}

export function FileRow({ name, path, depth, dirPart, status, selected, ops, onClick }: FileRowProps) {
  const gone = status === 'D'
  return (
    <div className={`fv-row ${status ? `fv-changed ${NAME_CLASS[status]}` : ''} ${selected ? 'fv-sel' : ''}`} style={{ paddingLeft: indent(depth) + 16 }} data-testid="fv-file" data-path={path} data-selected={selected} title={path} onClick={onClick} onContextMenu={(e) => ops.openMenu(e, { path, dir: false, gone })} {...ops.drag(path, parentOf(path))} draggable={!gone}>
      <FileTypeIcon name={name} size={16} />
      <span className={`fv-name ${gone ? 'fv-del' : ''}`}>{name}</span>
      {dirPart && <span className="fv-dir">{dirPart}</span>}
      {status && <StatusBadge status={status} className="fv-badge" />}
    </div>
  )
}

interface FolderRowProps {
  name: string
  path: string
  depth: number
  isOpen: boolean
  changed: boolean
  selected: boolean
  ops: TreeOps
  onClick: () => void
}

export function FolderRow({ name, path, depth, isOpen, changed, selected, ops, onClick }: FolderRowProps) {
  return (
    <div className={`fv-row fv-folder ${selected ? 'fv-sel' : ''} ${ops.dropDir === path ? 'fv-drop' : ''}`} style={{ paddingLeft: indent(depth) }} data-testid="fv-folder" data-path={path} onClick={onClick} onContextMenu={(e) => ops.openMenu(e, { path, dir: true })} {...ops.drag(path, path)}>
      <Ico as={isOpen ? ChevronDown : ChevronRight} size={13} style={{ flex: 'none', opacity: 0.7 }} />
      <FolderTypeIcon name={name} open={isOpen} size={16} />
      <span className="fv-name">{name}</span>
      {changed && <span className="fv-dot" title="Contains changed files" />}
    </div>
  )
}
