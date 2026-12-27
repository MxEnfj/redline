import { useState } from 'react'
import DeleteButton from './DeleteButton'
import { EmojiField, Length, Segmented } from './Fields'

const PICKS = ['🤕', '🤒', '🍺', '⚡', '🔥', '🥶', '🎧', '🧊']
const MAX_MINS = 43200 // 30 days

function ActionChips({ legend, actions, picked, onToggle }) {
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="chips">
        {actions.map((a) => (
          <button type="button" key={a.id} aria-pressed={picked.includes(a.id)} onClick={() => onToggle(a.id)}>{a.emoji} {a.name}</button>
        ))}
      </div>
    </fieldset>
  )
}

/** Creates a custom effect, or edits one. `actions`: the power actions in use, which start and clear it. */
export default function EffectForm({ effect, actions, onSave, onDelete }) {
  const [name, setName] = useState(effect?.name ?? '')
  const [emoji, setEmoji] = useState(effect?.emoji ?? '')
  const [sign, setSign] = useState(effect && effect.value > 0 ? 1 : -1)
  const [points, setPoints] = useState(effect ? String(Math.abs(effect.value)) : '5')
  const [forever, setForever] = useState(!!effect && effect.mins === null)
  const [mins, setMins] = useState(effect?.mins ?? 180)
  const [startedBy, setStartedBy] = useState(effect?.startedBy ?? [])
  const [clearedBy, setClearedBy] = useState(effect?.clearedBy ?? [])

  // An action either starts it or clears it.
  const toggle = (list, setList, setOther) => (id) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
    setOther((other) => other.filter((x) => x !== id))
  }
  const live = (ids) => ids.some((id) => actions.some((a) => a.id === id))
  const n = Math.round(Number(points))
  const problem = !name.trim() ? 'Give it a name.'
    : !emoji ? 'Pick an icon.'
      : !(points.trim() && n >= 1 && n <= 60) ? 'Power needs a number from 1 to 60.'
        : !forever && mins === null ? 'Set how long it lasts, up to 30 days.'
          : forever && !live(clearedBy) ? 'Pick at least one action that clears it, or it would never end.'
            : null

  return (
    <form
      className="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!problem) onSave({ id: effect?.id, name: name.trim(), emoji, value: sign * n, mins: forever ? null : mins, startedBy, clearedBy })
      }}
    >
      <label className="field">
        <span>Name</span>
        <input value={name} maxLength={24} autoComplete="off" enterKeyHint="done" placeholder="Headache" onChange={(e) => setName(e.target.value)} />
      </label>
      <EmojiField value={emoji} picks={PICKS} onChange={setEmoji} />
      <div className="field">
        <span>Power</span>
        <div className="fx-power">
          <Segmented name="fx-sign" options={[[-1, 'Lowers'], [1, 'Raises']]} value={sign} onChange={setSign} />
          <span className="num-input">
            <i className="num-sign">{sign < 0 ? '−' : '+'}</i>
            <input type="text" inputMode="numeric" autoComplete="off" aria-label="Points" value={points} onChange={(e) => setPoints(e.target.value)} onFocus={(e) => e.target.select()} />
            <i>⚡</i>
          </span>
        </div>
      </div>
      <div className="field">
        <span>Lasts</span>
        <Segmented name="fx-lasts" options={[[false, 'A set time'], [true, 'Until cleared']]} value={forever} onChange={setForever} />
        {!forever && <div className="fx-length"><Length label="For" value={mins} max={MAX_MINS} onChange={setMins} /></div>}
      </div>
      <ActionChips legend="Starts when you log" actions={actions} picked={startedBy} onToggle={toggle(startedBy, setStartedBy, setClearedBy)} />
      <ActionChips legend={forever ? 'Cleared when you log' : 'Cleared early when you log (optional)'} actions={actions} picked={clearedBy} onToggle={toggle(clearedBy, setClearedBy, setStartedBy)} />
      <p className="muted small">
        Timed actions count when they end. Logging a starter again restarts the time, it doesn't stack.{' '}
        {effect ? 'Changes also apply to days since you made this effect.' : 'It counts from now on, so earlier days keep their score.'}
      </p>
      {!live(startedBy) && <p className="muted small">Nothing starts it yet. Pick an action above, or make one in Log power first.</p>}
      {problem && (name || emoji || effect) && <p className="error">{problem}</p>}
      <button type="submit" className="btn primary" disabled={!!problem}>Save</button>
      {effect && <DeleteButton question={`Delete ${effect.name}? If it's active it stops now. Past days keep their score.`} onDelete={onDelete} />}
    </form>
  )
}
