import { useState } from 'react'
import Sheet from './Sheet'

/** What gets stored: `name` is what the log shows. */
export const cleanNote = ({ title, text }) => ({ title: title.trim(), text: text.trim(), name: title.trim() || 'Note' })

export function NoteFields({ note, onChange }) {
  return (
    <>
      <label className="field">
        <span>Title</span>
        <input value={note.title} maxLength={60} autoComplete="off" placeholder="What happened" onChange={(e) => onChange({ ...note, title: e.target.value })} />
      </label>
      <label className="field">
        <span>Description (optional)</span>
        <textarea rows="4" value={note.text} onChange={(e) => onChange({ ...note, text: e.target.value })} />
      </label>
    </>
  )
}

/** Adds a note to the log at the current time. */
export default function NoteSheet({ onSave, onClose }) {
  const [note, setNote] = useState({ title: '', text: '' })
  const clean = cleanNote(note)
  const ready = !!(clean.title || clean.text)
  return (
    <Sheet title="📝 Add note" onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); if (ready) onSave(clean) }}>
        <NoteFields note={note} onChange={setNote} />
        <p className="muted small">Saved with the time you add it. Notes never change your scores.</p>
        <button type="submit" className="btn primary" disabled={!ready}>Save</button>
      </form>
    </Sheet>
  )
}
