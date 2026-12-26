import { useState } from 'react'
import { scoringOf } from '../engine'
import { TUNING, changesFrom, fromField, toField } from '../tuning'

const UNITS = { score: '⚡', mins: 'min', hours: 'h' }

function Field({ field: f, value, onChange }) {
  return (
    <label className="num">
      <span>{f.label}</span>
      <span className="num-input">
        {f.sign && <i className="num-sign">{f.sign}</i>}
        {f.kind === 'clock'
          ? <input type="time" value={value} onChange={(e) => onChange(e.target.value)} />
          : <input type="text" inputMode={f.kind === 'hours' ? 'decimal' : 'numeric'} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} />}
        {UNITS[f.kind] && <i>{UNITS[f.kind]}</i>}
      </span>
    </label>
  )
}

/** The numbers behind a default action. `onSave` gets what differs from the shipped ones, or null for none. */
export default function TuningForm({ action, onSave }) {
  const groups = TUNING[action.id] ?? []
  const fields = groups.flatMap((g) => g.fields)
  const start = scoringOf(action)
  const [text, setText] = useState(() => Object.fromEntries(fields.map((f) => [f.key, toField(f, start[f.key])])))
  const bad = fields.some((f) => fromField(f, text[f.key]) === null)
  return (
    <form
      className="form tuning"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!bad) onSave(changesFrom(action.id, Object.fromEntries(fields.map((f) => [f.key, fromField(f, text[f.key])]))))
      }}
    >
      {groups.map((g) => (
        <fieldset key={g.title}>
          <legend>{g.title}</legend>
          <div className={`tuning-row${g.fields.length > 3 ? ' many' : ''}`}>
            {g.fields.map((f) => <Field key={f.key} field={f} value={text[f.key]} onChange={(v) => setText((t) => ({ ...t, [f.key]: v }))} />)}
          </div>
          {g.hint && <p className="hint">{g.hint}</p>}
        </fieldset>
      ))}
      <p className="muted small">Changes also apply to days already logged, so your charts can shift a little.</p>
      {bad && <p className="error" role="alert">Every box needs a number.</p>}
      <button type="submit" className="btn primary" disabled={bad}>Save</button>
      {action.tuning && <button type="button" className="btn" onClick={() => onSave(null)}>Back to the original numbers</button>}
    </form>
  )
}
