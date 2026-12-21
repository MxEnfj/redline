import { useState } from 'react'
import { addOutput } from '../db'
import { WEEKDAYS } from '../output'
import { toInput } from '../format'

const num = (v) => Math.round(v * 100) / 100

/** Debug menu, Output section. Anything that writes only works in the sandbox. */
export default function OutputDebug({ output, engineNow, sandbox, weekday, onWeekday, onSandbox, onSwitch }) {
  const { today, plans } = output
  const all = plans.flatMap((p) => p.actions.map((a) => ({ plan: p, a, key: `${p.id}|${a.id}` })))
  const [pick, setPick] = useState('')
  const [amount, setAmount] = useState('')
  const [when, setWhen] = useState(() => toInput(new Date(engineNow).toISOString()))
  const [message, setMessage] = useState(null)
  const [target, setTarget] = useState('')
  const chosen = all.find((x) => x.key === pick) ?? all[0]
  const timed = chosen?.a.type === 'timed'
  const plan = plans.find((p) => p.id === target) ?? plans.find((p) => p.id !== today.plan?.id) ?? plans[0]

  const add = async () => {
    const n = Number(amount || (timed ? 30 : 1))
    const start = Date.parse(when)
    if (!Number.isInteger(n) || n < 1) return setMessage('Use a whole number, 1 or more.')
    if (!Number.isFinite(start)) return setMessage('Pick a time.')
    const end = timed ? start + n * 60000 : null
    if ((end ?? start) > Math.max(engineNow, Date.now()) + 60000) return setMessage("It can't end after the engine's now.")
    await addOutput(chosen.a, chosen.plan.id, {
      start: new Date(start).toISOString(), end: end && new Date(end).toISOString(), quantity: timed ? null : n,
    })
    setMessage(`Added ${chosen.a.emoji} ${n}${timed ? ' min' : ''}.`)
  }
  const switchTo = (mode) =>
    onSwitch({ planId: plan.id, title: plan.title, mode, after: today.start, voidIds: mode === 'now' ? today.entries.map((e) => e.id) : [] })

  return (
    <>
      <div className="dbg-scroll-x">
        <table className="dbg-table dbg-output">
          <thead><tr><th>{today.plan?.title}</th><th>Weight</th><th>/stack</th><th>Done</th><th>Counted</th><th>Adds</th></tr></thead>
          <tbody>
            {today.rows.map((r) => (
              <tr key={r.action.id}>
                <th>{r.action.emoji}<span className="muted"> {r.min}/{r.avg}/{r.max}</span></th>
                <td>{num(r.weight)}%</td><td>{num(r.perStack)}%</td><td>{r.done}</td><td>{r.counted}</td><td>{num(r.contribution)}%</td>
              </tr>
            ))}
            <tr className="dbg-total"><th>Action Score</th><td /><td /><td /><td /><td>{today.score === null ? '—' : `${num(today.score)}%`}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="small muted">Output day since {toInput(new Date(today.start).toISOString()).replace('T', ' ')} ({today.wake ? 'sleep end' : 'midnight'}).</p>

      <label className="dbg-field">
        <span>Today is</span>
        <select value={weekday ?? ''} onChange={(e) => onWeekday(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Real weekday</option>
          {WEEKDAYS.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>

      {!sandbox ? (
        <>
          <p className="small muted">Adding entries and switching plans here only works in the sandbox, so your real log stays clean.</p>
          <div className="dbg-buttons"><button type="button" className="btn small" onClick={onSandbox}>Open sandbox</button></div>
        </>
      ) : (
        <>
          <h3>Add an entry</h3>
          {chosen ? (
            <>
              <label className="dbg-field">
                <span>Action</span>
                <select value={chosen.key} onChange={(e) => setPick(e.target.value)}>
                  {plans.map((p) => (
                    <optgroup key={p.id} label={p.title}>
                      {p.actions.map((a) => <option key={a.id} value={`${p.id}|${a.id}`}>{a.emoji} {a.name}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="dbg-field">
                <span>{timed ? 'Minutes' : 'Quantity'}</span>
                <input type="number" inputMode="numeric" min="1" value={amount} placeholder={timed ? '30' : '1'} onChange={(e) => setAmount(e.target.value)} />
              </label>
              <label className="dbg-field">
                <span>Starts</span>
                <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              </label>
              <div className="dbg-buttons"><button type="button" className="btn small" onClick={add}>Add entry</button></div>
            </>
          ) : <p className="small muted">No plan has output actions yet.</p>}
          {message && <p className="small muted" role="status">{message}</p>}

          <h3>Switch plan</h3>
          <label className="dbg-field">
            <span>To</span>
            <select value={plan.id} onChange={(e) => setTarget(e.target.value)}>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.title}{p.id === today.plan?.id ? ' (active)' : ''}</option>)}
            </select>
          </label>
          <div className="dbg-buttons">
            <button type="button" className="btn small" onClick={() => switchTo('next')}>Freeze today</button>
            <button type="button" className="btn small" onClick={() => switchTo('now')}>Reset today</button>
          </div>
        </>
      )}
    </>
  )
}
