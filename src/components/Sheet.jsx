import { useEffect, useRef } from 'react'

/** Bottom sheet. A native dialog, so Escape and Android's back gesture close it. */
/**
 * `extra`: buttons shown before the close button in the header. `onBack`: the way to the view before,
 * for a sheet with several; `viewKey` says which one shows, so a new one starts at the top.
 */
export default function Sheet({ title, extra, onBack, viewKey, onClose, children }) {
  const ref = useRef(null)
  const heading = useRef(null)
  const shown = useRef(viewKey)
  const pressedBackdrop = useRef(false)

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    if (shown.current === viewKey) return
    shown.current = viewKey
    ref.current.scrollTop = 0
    heading.current.focus()
  }, [viewKey])

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (e.target === ref.current) (onBack ?? onClose)()
      }}
      onPointerDown={(e) => (pressedBackdrop.current = e.target === ref.current)}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === ref.current) onClose()
      }}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          {onBack && <button type="button" className="sheet-back" aria-label="Back" onClick={onBack}>‹</button>}
          <h2 ref={heading} tabIndex={-1} autoFocus>{title}</h2>
          {extra && <span className="sheet-extra">{extra}</span>}
          <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>×</button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
