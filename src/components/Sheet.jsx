import { useEffect, useRef } from 'react'

/** Bottom sheet. A native dialog, so Escape and Android's back gesture close it. */
export default function Sheet({ title, onClose, children }) {
  const ref = useRef(null)
  const pressedBackdrop = useRef(false)

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => (pressedBackdrop.current = e.target === ref.current)}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === ref.current) onClose()
      }}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 tabIndex={-1} autoFocus>{title}</h2>
          <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>×</button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
