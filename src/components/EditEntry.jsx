import { useState } from 'react'
import { deleteEntry, saveEntry } from '../db'
import { sizesFor, checkTimes, fromInput, toInput } from '../format'
import { explainOutput } from '../explain'
import { hasPart2 } from '../mood'
import { isOutput } from '../output'
import DeleteButton from './DeleteButton'
import ExplainSheet from './ExplainSheet'
import { Stepper } from './Fields'
import { Part1, Part2 } from './MoodFields'
import { NoteFields, cleanNote } from './NoteSheet'
import Sheet from './Sheet'

/** `output`: the score of every output day, for output entries. */
export default function EditEntry({ entry, action, ownFx, output, onClose }) {
  const [explaining, setExplaining] = useState(false)
  const [start, setStart] = useState(toInput(entry.start))
  const [end, setEnd] = useState(toInput(entry.end))
  const [size, setSize] = useState(entry.size)
  const [quantity, setQuantity] = useState(entry.quantity)
  const [answers, setAnswers] = useState(entry.answers ?? {})
  const [note, setNote] = useState({ title: entry.title ?? '', text: entry.text ?? '' })
  const [error, setError] = useState(null)
  const max = toInput(new Date().toISOString())

  const isNote = entry.type === 'note'

  const save = async (e) => {
    e.preventDefault()
    const changes = {
      start: fromInput(start, entry.start),
      end: entry.type === 'timed' ? fromInput(end, entry.end) : null,
      size,
      ...(entry.type === 'check' && { answers }),
      ...(entry.type === 'counted' && { quantity: Number(quantity) }),
      ...(isNote && cleanNote(note)),
    }
    const problem = checkTimes({ type: entry.type, wasRunning: entry.end === null, ...changes })
    if (problem) return setError(problem)
    if (entry.type === 'counted' && !(Number.isInteger(changes.quantity) && changes.quantity >= 1)) return setError('Use a whole number, 1 or more.')
    if (isNote && !changes.title && !changes.text) return setError('Write a title or a description.')
    await saveEntry(entry.id, changes)
    onClose()
  }

  const day = isOutput(entry) && output?.days.find((d) => d.entries.some((e) => e.id === entry.id))
  const sections = isOutput(entry)
    ? explainOutput(entry, day && day.plan?.id === entry.planId && day.rows.find((r) => r.action.id === entry.actionId), output?.gains[entry.id])
    : undefined

  return (
    <Sheet
      title={`${entry.emoji} ${entry.name}`}
      onClose={onClose}
      extra={!isNote && <button type="button" className="round-btn" aria-label="How this action is scored" onClick={() => setExplaining(true)}>?</button>}
    >
      {explaining && <ExplainSheet action={isOutput(entry) ? { emoji: entry.emoji, name: entry.name } : action} ownFx={ownFx} sections={sections} onClose={() => setExplaining(false)} />}
      <form className="form" noValidate onSubmit={save}>
        {isNote && <NoteFields note={note} onChange={(v) => { setNote(v); setError(null) }} />}
        <label className="field">
          <span>{isNote ? 'When' : 'Start'}</span>
          <input type="datetime-local" value={start} max={max} onChange={(e) => { setStart(e.target.value); setError(null) }} />
        </label>
        {entry.type === 'timed' && (
          <label className="field">
            <span>End{entry.end === null && ' (empty while running)'}</span>
            <input type="datetime-local" value={end} max={max} onChange={(e) => { setEnd(e.target.value); setError(null) }} />
          </label>
        )}
        {entry.type === 'counted' && <Stepper label="How many" value={quantity} min={1} onChange={(v) => { setQuantity(v); setError(null) }} />}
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
