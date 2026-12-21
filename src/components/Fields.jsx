import { firstEmoji } from '../format'

export function Num({ label, value, onChange, min, max, unit }) {
  return (
    <label className="num">
      <span>{label}</span>
      <span className="num-input">
        <input type="number" inputMode="numeric" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} />
        {unit && <i>{unit}</i>}
      </span>
    </label>
  )
}

export function Segmented({ name, options, value, onChange }) {
  return (
    <div className="segmented">
      {options.map(([id, label]) => (
        <label key={id}>
          <input type="radio" name={name} checked={value === id} onChange={() => onChange(id)} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  )
}

export function EmojiField({ value, picks, onChange }) {
  return (
    <div className="field">
      <label htmlFor="emoji">Icon</label>
      <div className="emoji-row">
        <input
          id="emoji"
          className="emoji-input"
          value={value}
          placeholder="🙂"
          autoComplete="off"
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(firstEmoji(e.target.value))}
        />
        <div className="picks">
          {picks.map((p) => (
            <button type="button" key={p} aria-label={`Use ${p}`} aria-pressed={value === p} onClick={() => onChange(p)}>{p}</button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** A number with − and + around it. Typing is allowed too, so `value` can be a string. */
export function Stepper({ label, value, onChange, min = 0, max = Infinity, step = 1, unit }) {
  const n = Number(value) || 0
  // From an off-step number, the first press lands on the next step.
  const move = (to) => onChange(Math.min(max, Math.max(min, to)))
  return (
    <div className="stepper-field">
      <span aria-hidden="true">{label}</span>
      <div className="stepper">
        <button type="button" aria-label={`${label}: less`} disabled={n <= min} onClick={() => move((Math.ceil(n / step) - 1) * step)}>−</button>
        <input type="number" inputMode="numeric" aria-label={unit ? `${label}, ${unit}` : label} value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} />
        <button type="button" aria-label={`${label}: more`} disabled={n >= max} onClick={() => move((Math.floor(n / step) + 1) * step)}>+</button>
      </div>
    </div>
  )
}
