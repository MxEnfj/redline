import { useState } from 'react'
import { CAUSE_OPTIONS, CLEAR_OPTIONS } from '../engine'
import { EmojiField, Num, Segmented } from './Fields'

const QUICK_PICKS = ['💧', '🚶', '☀️', '🧘', '🍺', '🎮', '📚', '🚿']
const TYPES = [
  { id: 'tap', label: 'Tap', hint: 'One tap logs the time.' },
  { id: 'timed', label: 'Timed', hint: 'One tap starts a timer, End stops it.' },
  { id: 'sized', label: 'Sized', hint: 'Asks for Low, Average or Big.' },
]

export const DEFAULT_SCORING = {
  enabled: false,
  tap: { score: 5, duration: 60, maxStacks: 1 },
  sized: { low: { score: 2, duration: 60 }, average: { score: 5, duration: 60 }, big: { score: 10, duration: 60 } },
  timed: { interval: 30, score: 5, cap: 15, after: 'hold', afterMins: 60 },
  causes: { effect: '', duration: 180 },
  clears: [],
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)))

/** Keeps every number in its allowed range before saving. */
function cleanScoring(s) {
  if (!s.enabled) return null
  const sized = (x) => ({ score: clamp(x.score, -30, 30), duration: clamp(x.duration, 0, 10080) })
  return {
    enabled: true,
    tap: { score: clamp(s.tap.score, -30, 30), duration: clamp(s.tap.duration, 0, 10080), maxStacks: clamp(s.tap.maxStacks, 1, 10) },
    sized: { low: sized(s.sized.low), average: sized(s.sized.average), big: sized(s.sized.big) },
    timed: {
      interval: clamp(s.timed.interval, 1, 1440), score: clamp(s.timed.score, -30, 30), cap: clamp(s.timed.cap, 0, 100),
      after: s.timed.after === 'fade' ? 'fade' : 'hold', afterMins: clamp(s.timed.afterMins, 0, 10080),
    },
    causes: s.causes.effect ? { effect: s.causes.effect, duration: clamp(s.causes.duration, 1, 10080) } : null,
    clears: s.clears,
  }
}

function ScoringFields({ type, scoring, set }) {
  const at = (path, value) => {
    const next = structuredClone(scoring)
    let o = next
    for (const k of path.slice(0, -1)) o = o[k]
    o[path.at(-1)] = value
    set(next)
  }
  return (
    <div className="scoring">
      {type === 'tap' && (
        <div className="num-row">
          <Num label="Score" value={scoring.tap.score} min={-30} max={30} onChange={(v) => at(['tap', 'score'], v)} />
          <Num label="Duration" unit="min" value={scoring.tap.duration} min={0} onChange={(v) => at(['tap', 'duration'], v)} />
          <Num label="Max stacks" value={scoring.tap.maxStacks} min={1} max={10} onChange={(v) => at(['tap', 'maxStacks'], v)} />
        </div>
      )}
      {type === 'sized' &&
        ['low', 'average', 'big'].map((size) => (
          <div className="num-row" key={size}>
            <span className="num-size">{size[0].toUpperCase() + size.slice(1)}</span>
            <Num label="Score" value={scoring.sized[size].score} min={-30} max={30} onChange={(v) => at(['sized', size, 'score'], v)} />
            <Num label="Duration" unit="min" value={scoring.sized[size].duration} min={0} onChange={(v) => at(['sized', size, 'duration'], v)} />
          </div>
        ))}
      {type === 'timed' && (
        <>
          <div className="num-row">
            <Num label="Every" unit="min" value={scoring.timed.interval} min={1} onChange={(v) => at(['timed', 'interval'], v)} />
            <Num label="Score" value={scoring.timed.score} min={-30} max={30} onChange={(v) => at(['timed', 'score'], v)} />
            <Num label="Cap" value={scoring.timed.cap} min={0} onChange={(v) => at(['timed', 'cap'], v)} />
          </div>
          <div className="field">
            <span>After it ends</span>
            <div className="num-row">
              <Segmented name="after" options={[['hold', 'Hold'], ['fade', 'Fade']]} value={scoring.timed.after} onChange={(v) => at(['timed', 'after'], v)} />
              <Num label="For" unit="min" value={scoring.timed.afterMins} min={0} onChange={(v) => at(['timed', 'afterMins'], v)} />
            </div>
          </div>
        </>
      )}

      <div className="field">
        <span>Causes</span>
        <div className="num-row">
          <select value={scoring.causes.effect} onChange={(e) => at(['causes', 'effect'], e.target.value)} aria-label="Effect it causes">
            <option value="">Nothing</option>
            {CAUSE_OPTIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          {scoring.causes.effect && (
            <Num label="For" unit="min" value={scoring.causes.duration} min={1} onChange={(v) => at(['causes', 'duration'], v)} />
          )}
        </div>
      </div>

      <fieldset className="field">
        <legend>Clears</legend>
        <div className="chips">
          {CLEAR_OPTIONS.map(([id, label]) => {
            const on = scoring.clears.includes(id)
            return (
              <button
                type="button" key={id} aria-pressed={on}
                onClick={() => set({ ...scoring, clears: on ? scoring.clears.filter((c) => c !== id) : [...scoring.clears, id] })}
              >
                {label}
              </button>
            )
          })}
        </div>
      </fieldset>
    </div>
  )
}

/** Creates an action, or edits a custom one (its type stays fixed). */
/** `effects`: the custom effects in use; `onSave` gets what the action does to each in `links`. */
export default function ActionForm({ action, effects = [], onSave, confirmDelete, onDelete, onKeep }) {
  const [name, setName] = useState(action?.name ?? '')
  const [emoji, setEmoji] = useState(action?.emoji ?? '')
  const [type, setType] = useState(action?.type ?? 'tap')
  const [scoring, setScoring] = useState(() =>
    action?.scoring ? { ...structuredClone(DEFAULT_SCORING), ...structuredClone(action.scoring), causes: action.scoring.causes ?? DEFAULT_SCORING.causes } : DEFAULT_SCORING,
  )
  const [links, setLinks] = useState(() =>
    Object.fromEntries(effects.map((f) => [f.id, !action ? '' : f.startedBy.includes(action.id) ? 'starts' : f.clearedBy.includes(action.id) ? 'clears' : ''])),
  )
  const linked = Object.values(links).some(Boolean)
  const ready = name.trim() !== '' && emoji !== ''

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onSave({ name: name.trim(), emoji, type, scoring: cleanScoring(scoring) }, links)
      }}
    >
      {confirmDelete && (
        <div className="confirm" role="alert">
          <p>Delete {action.name}? It leaves the Log power grid. Its past entries stay in your log.</p>
          <div className="buttons">
            <button type="button" className="btn" onClick={onKeep}>Keep</button>
            <button type="button" className="btn primary" onClick={onDelete}>Delete</button>
          </div>
        </div>
      )}
      <label className="field">
        <span>Name</span>
        <input value={name} maxLength={24} autoComplete="off" enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
      </label>

      <EmojiField value={emoji} picks={QUICK_PICKS} onChange={setEmoji} />

      {!action && (
        <fieldset className="field">
          <legend>Type</legend>
          <Segmented name="type" options={TYPES.map((t) => [t.id, t.label])} value={type} onChange={setType} />
          <p className="hint">{TYPES.find((t) => t.id === type).hint}</p>
        </fieldset>
      )}

      <label className="toggle">
        <span>
          Affects Power
          <i className="muted">{scoring.enabled ? 'Changes your Power when logged.' : linked ? 'No score of its own, only your effects below.' : 'Log only.'}</i>
        </span>
        <input type="checkbox" role="switch" checked={scoring.enabled} onChange={(e) => setScoring({ ...scoring, enabled: e.target.checked })} />
      </label>
      {scoring.enabled && <ScoringFields type={type} scoring={scoring} set={setScoring} />}

      {effects.length > 0 && (
        <fieldset className="field">
          <legend>Your effects</legend>
          <div className="fx-links">
            {effects.map((f) => (
              <div key={f.id}>
                <span>{f.emoji} {f.name}</span>
                <Segmented name={`link-${f.id}`} options={[['', 'Nothing'], ['starts', 'Starts'], ['clears', 'Clears']]} value={links[f.id]} onChange={(v) => setLinks({ ...links, [f.id]: v })} />
              </div>
            ))}
          </div>
        </fieldset>
      )}

      <button type="submit" className="btn primary" disabled={!ready}>Save</button>
    </form>
  )
}
