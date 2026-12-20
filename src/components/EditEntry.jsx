import { useState } from 'react'
import { deleteEntry, saveEntry } from '../db'
import { sizesFor, checkTimes, fromInput, toInput } from '../format'
import { hasPart2 } from '../mood'
import DeleteButton from './DeleteButton'
import ExplainSheet from './ExplainSheet'
import { Part1, Part2 } from './MoodFields'
import Sheet from './Sheet'

export default function EditEntry({ entry, action, onClose }) {
  const [explaining, setExplaining] = useState(false)
  const [start, setStart] = useState(toInput(entry.start))
  const [end, setEnd] = useState(toInput(entry.end))
  const [size, setSize] = useState(entry.size)
  const [answers, setAnswers] = useState(entry.answers ?? {})
  const [error, setError] = useState(null)
  const max = toInput(new Date().toISOString())

  const save = async (e) => {
    e.preventDefault()
    const changes = {
      start: fromInput(start, entry.start),
      end: entry.type === 'timed' ? fromInput(end, entry.end) : null,
      size,
      ...(entry.type === 'check' && { answers }),
    }
    const problem = checkTimes({ type: entry.type, wasRunning: entry.end === null, ...changes })
    if (problem) return setError(problem)
    await saveEntry(entry.id, changes)
    onClose()
  }

  return (
    <Sheet
      title={`${entry.emoji} ${entry.name}`}
      onClose={onClose}
      extra={<button type="button" className="round-btn" aria-label="How this action is scored" onClick={() => setExplaining(true)}>?</button>}
    >
      {explaining && <ExplainSheet action={action} onClose={() => setExplaining(false)} />}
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
              {sizesFor(entry.actionId).map((s) => (
                <label key={s.id}>
                  <input type="radio" name="size" checked={size === s.id} onChange={() => setSize(s.id)} />
                  <span>{s.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {entry.type === 'check' && (
          <div className="check-fields">
            <Part1 answers={answers} onChange={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} />
            {hasPart2(entry.answers) && <Part2 answers={answers} onChange={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))} />}
          </div>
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
