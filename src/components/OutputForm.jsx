import { useState } from 'react'
import { WEEKDAYS, actionError, everyDay, shares } from '../output'
import { EmojiField, Segmented, Stepper } from './Fields'

const QUICK_PICKS = ['📝', '📞', '💼', '🎨', '📈', '📣', '🛠️', '🎯']
const TYPES = [['counted', 'Counted'], ['timed', 'Time based']]
const HINTS = {
  counted: 'One stack is one item, like one cover letter.',
  timed: 'One stack is one block of time. Sessions add up over the day, and only full blocks count.',
}

const int = (v) => (v === '' || v === null ? NaN : Number(v))
const override = (v) => (v === '' || v === null ? null : Number(v))

/** Creates or edits an output action of `plan`. The type is fixed once it exists, so its entries keep their meaning. */
export default function OutputForm({ plan, action, onSave, confirmDelete, onDelete, onKeep }) {
  const [form, setForm] = useState(() => ({
    emoji: '', name: '', description: '', type: 'counted', min: 0, avg: 1, max: 2, ...action, stackMins: action?.stackMins ?? 30,
  }))
  const [days, setDays] = useState(() => structuredClone(action?.days ?? everyDay()))
  const custom = plan.weightMode === 'custom'
  const [weight, setWeight] = useState(() =>
    action ? shares(plan.actions, 'custom')[plan.actions.findIndex((a) => a.id === action.id)] : 100 / (plan.actions.length + 1),
  )
  const only = plan.actions.length + (action ? 0 : 1) === 1
  const set = (changes) => setForm((f) => ({ ...f, ...changes }))
  const setDay = (i, changes) => setDays((ds) => ds.map((d, j) => (j === i ? { ...d, ...changes } : d)))

  const fields = {
    id: action?.id, emoji: form.emoji, name: form.name.trim(), description: form.description.trim(), type: form.type,
    stackMins: form.type === 'timed' ? int(form.stackMins) : null,
    min: int(form.min), avg: int(form.avg), max: int(form.max),
    days: days.map((d) => ({ on: d.on, min: override(d.min), avg: override(d.avg), max: override(d.max) })),
  }
  const error = actionError(fields)
  const ready = fields.name !== '' && fields.emoji !== '' && !error

  return (
    <form
      className="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onSave({ ...fields, weight: custom && !only ? weight : null })
      }}
    >
      {confirmDelete && (
        <div className="confirm" role="alert">
          <p>Delete {action.name}? It stops counting today and leaves the plan. Its entries stay in your log, and past days keep their scores.</p>
          <div className="buttons">
            <button type="button" className="btn" onClick={onKeep}>Keep</button>
            <button type="button" className="btn primary" onClick={onDelete}>Delete</button>
          </div>
        </div>
      )}
      <label className="field">
        <span>Name</span>
        <input value={form.name} maxLength={40} autoComplete="off" enterKeyHint="done" onChange={(e) => set({ name: e.target.value })} />
      </label>
      <EmojiField value={form.emoji} picks={QUICK_PICKS} onChange={(emoji) => set({ emoji })} />
      <label className="field">
        <span>Description (optional)</span>
        <textarea rows="2" value={form.description} onChange={(e) => set({ description: e.target.value })} />
      </label>

      <div className="field">
        <span>Type</span>
        {action ? <p>{TYPES.find(([id]) => id === form.type)[1]}</p> : <Segmented name="output-type" options={TYPES} value={form.type} onChange={(type) => set({ type })} />}
        <p className="hint">{HINTS[form.type]}</p>
      </div>
      {form.type === 'timed' && (
        <Stepper label="Stack length (min)" value={form.stackMins} min={5} step={5} onChange={(stackMins) => set({ stackMins })} />
      )}

      <div className="field">
        <span>Stacks per day</span>
        <div className="stepper-row">
          <Stepper label="Min" value={form.min} onChange={(min) => set({ min })} />
          <Stepper label="Average" value={form.avg} min={1} onChange={(avg) => set({ avg })} />
          <Stepper label="Max" value={form.max} min={1} onChange={(max) => set({ max })} />
        </div>
        <p className="hint">Average is your target. Past max, more stops counting.</p>
      </div>

      {custom && (
        <div className="field">
          <span>Weight</span>
          <div className="weight-row">
            <input type="range" min="0" max="100" value={Math.round(weight)} disabled={only} aria-label="Weight" onChange={(e) => setWeight(Number(e.target.value))} />
            <output>{Math.round(weight)}%</output>
          </div>
          <p className="hint">{only ? 'The only action in the plan always has 100%.' : 'The others make room in proportion.'}</p>
        </div>
      )}

      <fieldset className="field">
        <legend>Weekdays</legend>
        <div className="week">
          <span /><span /><span>Min</span><span>Avg</span><span>Max</span>
          {WEEKDAYS.map((name, i) => (
            <div className={`week-day${days[i].on ? '' : ' off'}`} key={name}>
              <input type="checkbox" role="switch" id={`day-${i}`} checked={days[i].on} onChange={(e) => setDay(i, { on: e.target.checked })} />
              <label htmlFor={`day-${i}`}>{name}</label>
              {['min', 'avg', 'max'].map((k) => (
                <input
                  key={k} type="number" inputMode="numeric" className="week-num" disabled={!days[i].on} aria-label={`${name} ${k}`}
                  placeholder={form[k]} value={days[i][k] ?? ''} onChange={(e) => setDay(i, { [k]: e.target.value })}
                />
              ))}
            </div>
          ))}
        </div>
        <p className="hint">Leave a box empty to use the numbers above.</p>
      </fieldset>

      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn primary" disabled={!ready}>Save</button>
      {action && <p className="muted small">Changes count from today. Past days keep their scores.</p>}
    </form>
  )
}
