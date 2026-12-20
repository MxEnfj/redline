import { useState } from 'react'
import { deleteEntry, saveEntry } from '../db'
import { SIZES, checkTimes, fromInput, toInput } from '../format'
import DeleteButton from './DeleteButton'
import Sheet from './Sheet'

export default function EditEntry({ entry, onClose }) {
  const [start, setStart] = useState(toInput(entry.start))
  const [end, setEnd] = useState(toInput(entry.end))
  const [size, setSize] = useState(entry.size)
  const [error, setError] = useState(null)
  const max = toInput(new Date().toISOString())

  const save = async (e) => {
    e.preventDefault()
    const changes = {
      start: fromInput(start, entry.start),
      end: entry.type === 'timed' ? fromInput(end, entry.end) : null,
      size,
    }
    const problem = checkTimes({ type: entry.type, wasRunning: entry.end === null, ...changes })
    if (problem) return setError(problem)
    await saveEntry(entry.id, changes)
    onClose()
  }

  return (
    <Sheet title={`${entry.emoji} ${entry.name}`} onClose={onClose}>
      <form className="form" noValidate onSubmit={save}>
        <label className="field">
          <span>Start</span>
          <input type="datetime-local" value={start} max={max} onChange={(e) => { setStart(e.target.value); setError(null) }} />
        </label>
        {entry.type === 'timed' && (
          <label className="field">
            <span>End{entry.end === null && ' (empty while running)'}</span>
            <input type="datetime-local" value={end} max={max} onChange={(e) => { setEnd(e.target.value); setError(null) }} />
          </label>
        )}
        {entry.type === 'sized' && (
          <fieldset className="field">
            <legend>Size</legend>
            <div className="segmented">
              {SIZES.map((s) => (
                <label key={s.id}>
                  <input type="radio" name="size" checked={size === s.id} onChange={() => setSize(s.id)} />
                  <span>{s.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="btn primary">Save</button>
        <DeleteButton
          question="Delete this entry? This can't be undone."
          onDelete={async () => {
            await deleteEntry(entry.id)
            onClose()
          }}
        />
      </form>
    </Sheet>
  )
}
