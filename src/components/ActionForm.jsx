import { useState } from 'react'
import { firstEmoji } from '../format'
import DeleteButton from './DeleteButton'

const QUICK_PICKS = ['💧', '🚶', '☀️', '🧘', '🍺', '🎮', '📚', '🚿']
const TYPES = [
  { id: 'tap', label: 'Tap', hint: 'One tap logs the time.' },
  { id: 'timed', label: 'Timed', hint: 'One tap starts a timer, End stops it.' },
  { id: 'sized', label: 'Sized', hint: 'Asks for Low, Average or Big.' },
]

/** Creates an action, or edits the name and emoji of a custom one. */
export default function ActionForm({ action, onSave, onDelete }) {
  const [name, setName] = useState(action?.name ?? '')
  const [emoji, setEmoji] = useState(action?.emoji ?? '')
  const [type, setType] = useState(action?.type ?? 'tap')
  const ready = name.trim() !== '' && emoji !== ''

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onSave({ name: name.trim(), emoji, type })
      }}
    >
      <label className="field">
        <span>Name</span>
        <input value={name} maxLength={24} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
      </label>

      <div className="field">
        <label htmlFor="emoji">Icon</label>
        <div className="emoji-row">
          <input
            id="emoji"
            className="emoji-input"
            value={emoji}
            placeholder="🙂"
            autoComplete="off"
            onFocus={(e) => e.target.select()}
            onChange={(e) => setEmoji(firstEmoji(e.target.value))}
          />
          <div className="picks">
            {QUICK_PICKS.map((p) => (
              <button type="button" key={p} aria-label={`Use ${p}`} aria-pressed={emoji === p} onClick={() => setEmoji(p)}>{p}</button>
            ))}
          </div>
        </div>
      </div>

      {!action && (
        <fieldset className="field">
          <legend>Type</legend>
          <div className="segmented">
            {TYPES.map((t) => (
              <label key={t.id}>
                <input type="radio" name="type" checked={type === t.id} onChange={() => setType(t.id)} />
                <span>{t.label}</span>
              </label>
            ))}
          </div>
          <p className="hint">{TYPES.find((t) => t.id === type).hint}</p>
        </fieldset>
      )}

      <button type="submit" className="btn primary" disabled={!ready}>Save</button>
      {action && <DeleteButton question={`Delete ${action.name}? Past entries stay in your log.`} onDelete={onDelete} />}
    </form>
  )
}
