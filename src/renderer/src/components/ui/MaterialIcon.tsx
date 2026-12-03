import { fileIconStem, folderIconStem } from '../../lib/materialIcons'

// The SVGs are plain files next to index.html (see the materialIcons plugin in electron.vite.config.ts).
function Svg({ stem, size, className }: { stem: string; size: number; className?: string }) {
  return (
    <span className={`mi ${className ?? ''}`} style={{ width: size, height: size }}>
      <img src={`./material-icons/${stem}.svg`} width={size} height={size} alt="" draggable={false} />
    </span>
  )
}

/** Material Icon Theme icon for a file (by name/extension) or a folder, like the VS Code extension. */
export function FileTypeIcon({ name, size = 16, light = false, className }: { name: string; size?: number; light?: boolean; className?: string }) {
  return <Svg stem={fileIconStem(name, light)} size={size} className={className} />
}

export function FolderTypeIcon({ name, open, size = 16, light = false, className }: { name: string; open: boolean; size?: number; light?: boolean; className?: string }) {
  return <Svg stem={folderIconStem(name, open, light)} size={size} className={className} />
}
