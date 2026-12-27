import { useState } from 'react'
import { time } from '../format'
import { AGGRESSIVE, LIGHT, MODES, blankModule, moduleSummary } from '../notify'
import DeleteButton from './DeleteButton'
import { EmojiField, Length, Segmented } from './Fields'

const PICKS = ['💧', '💊', '🧘', '🚶', '📵', '🍽️', '🎯', '⏰']

function Check({ label, hint, checked, onChange, children }) {
  return (
    <div className="nt-check">
      <label>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>{label}{hint && <i className="muted">{hint}</i>}</span>
      </label>
      {checked && children && <div className="nt-check-body">{children}</div>}
    </div>
  )
}

function Preview({ emoji, title, text }) {
  return (
    <div className="nt-preview">
      <span className="nt-emoji">{emoji}</span>
      <span><b>{title || 'Title'}</b><span>{text || 'Text'}</span></span>
    </div>
  )
}

function Snooze({ until, onChange }) {
  const [mins, setMins] = useState(60)
  const active = until && Date.parse(until) > Date.now()
  if (active) {
    return (
      <div className="setting">
        <span>Snoozed until {time(until)}</span>
        <button type="button" className="btn small" onClick={() => onChange(null)}>Resume</button>
      </div>
    )
  }
  return (
    <div className="nt-snooze">
      <Length label="Snooze all for" value={mins} max={1440} onChange={setMins} />
      <button type="button" className="btn" disabled={mins === null} onClick={() => onChange(new Date(Date.now() + mins * 60000).toISOString())}>Snooze</button>
    </div>
  )
}

/** Notification settings. `wired`: the protocols with a notification step. `onModule` opens one, or a new one. */
export function NotifySettings({ notify, wired, onChange, onModule }) {
  const set = (changes) => onChange({ ...notify, ...changes })
  const setIn = (key, changes) => set({ [key]: { ...notify[key], ...changes } })
  // A box that isn't a valid number yet keeps the last good one.
  const keep = (key, field) => (v) => v !== null && setIn(key, { [field]: v })
  const { mode, checkIn, lowPower } = notify
  return (
    <div className="form">
      <p className="nt-off">Not sending yet. Your choices are saved for when notifications work.</p>
      <div className="nt-modes" role="radiogroup" aria-label="Notification mode">
        {MODES.map(([id, label, hint]) => (
          <label key={id}>
            <input type="radio" name="notify-mode" checked={mode === id} onChange={() => set({ mode: id })} />
            <span><b>{label}{id === 'aggressive' && <em className="pill">In progress</em>}</b><i className="muted">{hint}</i></span>
          </label>
        ))}
      </div>

      {mode === 'light' && (
        <ul className="nt-list">
          {LIGHT.map((n) => <li key={n.title}><Preview {...n} /><p className="muted small">{n.when}</p></li>)}
        </ul>
      )}

      {mode === 'aggressive' && (
        <>
          <dl className="nt-rules">{AGGRESSIVE.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          <Snooze until={notify.snoozeUntil} onChange={(snoozeUntil) => set({ snoozeUntil })} />
        </>
      )}

      {mode === 'custom' && (
        <div className="nt-checks">
          <Check label="Check in" hint="Counts from your last log. Opening the app without logging is still inactive." checked={checkIn.on} onChange={(on) => setIn('checkIn', { on })}>
            <div className="num-row">
              <Length label="Every" value={checkIn.every} onChange={keep('checkIn', 'every')} />
              <Length label="Again, if ignored, every" value={checkIn.reping} onChange={keep('checkIn', 'reping')} />
            </div>
            <p className="muted small">Never during sleep, a nap or your usual sleep hours.</p>
          </Check>
          <Check label="Outputs below minimum" hint="When Power is also about to drop." checked={notify.minimums.on} onChange={(on) => setIn('minimums', { on })} />
          <Check label="Low Power tip" hint="Suggests the action that raises Power fastest." checked={lowPower.on} onChange={(on) => setIn('lowPower', { on })}>
            <PowerBelow value={lowPower.below} onChange={(below) => setIn('lowPower', { below })} />
          </Check>
          <Check label="My own notifications" hint="Your words, on your schedule or from a protocol." checked={notify.modulesOn} onChange={(modulesOn) => set({ modulesOn })}>
            {notify.modules.length > 0 && (
              <ul className="p-list">
                {notify.modules.map((m) => (
                  <li key={m.id} className={`p-row${m.on ? '' : ' off'}`}>
                    <button type="button" className="p-open" onClick={() => onModule(m)}>
                      <span className="nt-emoji">{m.emoji}</span>
                      <span className="p-text"><b>{m.title}</b><span className="muted">{moduleSummary(m, wired)}</span></span>
                    </button>
                    <input
                      type="checkbox" role="switch" className="p-switch" aria-label={`${m.title} on`} checked={m.on}
                      onChange={(e) => set({ modules: notify.modules.map((x) => (x.id === m.id ? { ...x, on: e.target.checked } : x)) })}
                    />
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn small dashed" onClick={() => onModule(blankModule())}>+ New notification</button>
          </Check>
        </div>
      )}
    </div>
  )
}

function PowerBelow({ value, onChange }) {
  const [text, setText] = useState(String(value))
  return (
    <label className="num nt-below">
      <span>When Power is below</span>
      <span className="num-input">
        <input
          type="text" inputMode="numeric" autoComplete="off" value={text} onFocus={(e) => e.target.select()} onBlur={() => setText(String(value))}
          onChange={(e) => {
            setText(e.target.value)
            const n = Number(e.target.value)
            if (e.target.value.trim() && Number.isInteger(n) && n >= 1 && n <= 100) onChange(n)
          }}
        />
        <i>⚡</i>
      </span>
    </label>
  )
}

/** One custom notification. */
export function ModuleForm({ module, wired, onSave, onDelete }) {
  const [m, setM] = useState(module)
  const set = (changes) => setM((x) => ({ ...x, ...changes }))
  const once = m.frequency === 'once'
  const linked = wired.some((p) => p.id === m.protocolId)
  const ready = m.title.trim() && m.emoji && (once || m.every !== null) && m.reping !== undefined
  return (
    <form
      className="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onSave({ ...m, title: m.title.trim(), text: m.text.trim(), every: m.every ?? 120, protocolId: linked ? m.protocolId : null })
      }}
    >
      <Preview {...m} />
      <EmojiField value={m.emoji} picks={PICKS} onChange={(emoji) => set({ emoji })} />
      <label className="field">
        <span>Title</span>
        <input value={m.title} maxLength={50} autoComplete="off" placeholder="Drink water" onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="field">
        <span>Text (optional)</span>
        <textarea rows="2" maxLength={160} value={m.text} onChange={(e) => set({ text: e.target.value })} />
      </label>
      <div className="field">
        <span>How often</span>
        <Segmented name="nt-frequency" options={[['once', 'Once'], ['every', 'Repeats']]} value={m.frequency} onChange={(frequency) => set({ frequency })} />
        {!once && <div className="fx-length"><Length label="Every" value={m.every} onChange={(every) => set({ every })} /></div>}
      </div>
      {once && (
        <label className="field">
          <span>Set off by a protocol</span>
          <select value={linked ? m.protocolId : ''} disabled={!wired.length} onChange={(e) => set({ protocolId: e.target.value || null })}>
            <option value="">{wired.length ? 'Pick a protocol' : 'No protocol has a notification step'}</option>
            {wired.map((p) => <option key={p.id} value={p.id}>{p.title}{p.on ? '' : ' (off)'}</option>)}
          </select>
          <p className="hint">In the Protocols tab, add a Notification step to a protocol and switch it on. When it reaches that step, this goes out.</p>
        </label>
      )}
      <div className="field">
        <span>If you ignore it</span>
        <Segmented name="nt-reping" options={[[false, 'Leave it'], [true, 'Send again']]} value={m.reping !== null} onChange={(on) => set({ reping: on ? 10 : null })} />
        {m.reping !== null && <div className="fx-length"><Length label="Every, until you open it" value={m.reping ?? 10} onChange={(v) => set({ reping: v ?? undefined })} /></div>}
      </div>
      <button type="submit" className="btn primary" disabled={!ready}>Save</button>
      {module.id && <DeleteButton question="Delete this notification?" onDelete={onDelete} />}
    </form>
  )
}
