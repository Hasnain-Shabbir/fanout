import { imageSrc, type ChatImage } from '@shared/chatImages'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { IconButton } from '../../components/ui/primitives'

/** One attached image over the whole window: fitted first, its own size on click. */
export function ImageViewer({ image, onClose }: { image: ChatImage; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [actual, setActual] = useState(false)
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog
      ref={dialog}
      className="image-viewer"
      data-testid="image-viewer"
      aria-label="Image"
      // Closing through the element lets it hand focus back to where it was.
      onClose={onClose}
      onClick={(e) => e.target !== e.currentTarget.querySelector('img') && dialog.current?.close()}
    >
      <img src={imageSrc(image)} alt="Attached image, full view" className={actual ? 'actual' : ''} title={actual ? 'Fit to window' : 'Show at full size'} onClick={() => setActual((a) => !a)} />
      <IconButton icon={X} title="Close (Esc)" label="Close image" testid="image-viewer-close" />
    </dialog>
  )
}
