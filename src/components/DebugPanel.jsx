import { useState } from 'react'
import { EXPECTED } from '../fixtures'
import { minutesLeft, shortDate, time, toInput } from '../format'
import Curve from './Curve'

const SLIDERS = [
  ['livePower', 'Live Power', 100],
  ['avgPower', 'Avg Power', 100],
  ['baseline', 'Baseline', 100],
  ['actionScore', 'Action Score', 200],
]
const JUMPS = [['−1d', -1440], ['−1h', -60], ['−15m', -15], ['+15m', 15], ['+1h', 60], ['+1d', 1440]]
const fmt = (v) => (v == null ? '--' : Math.round(v * 10) / 10)
const signed = (v) => (v > 0 ? `+${fmt(v)}` : `${fmt(v)}`)

function Section({ title, children, open = false }) {
  return (
    <details className="dbg-section" open={open}>
      <summary>{title}</summary>
      <div className="dbg-body">{children}</div>
    </details>
  )
}

function Breakdown({ result }) {
  const b = result.breakdown
  if (!b) return <p className="muted small">Asleep: Power isn't scored. Showing the last awake value.</p>
  return (
    <table className="dbg-table">
      <tbody>
        <tr><th>Peak</th><td>{b.peak}</td><td className="muted">{Math.floor(b.sleepMins / 60)}h {b.sleepMins % 60}m sleep{b.estimated ? ', estimated' : ''}</td></tr>
        {b.steps.map((s) => (
          <tr key={s.key}>
            <th>{s.emoji} {s.name}</th>
            <td>{signed(s.value)}</td>
            <td className="muted">{fmt(s.before)} → {fmt(s.after)}{s.left != null ? ` · ${minutesLeft(s.left)}` : s.state ? ` · ${s.state}` : ''}</td>
          </tr>
        ))}
        <tr className="dbg-total"><th>Raw E</th><td>{signed(b.E)}</td><td className="muted">K {b.K} · clock {b.clock}</td></tr>
        <tr className="dbg-total"><th>Power</th><td>{fmt(b.power)}</td><td className="muted">shown {Math.round(b.power)}</td></tr>
      </tbody>
    </table>
  )
}

export default function DebugPanel({ result, engineNow, debug, setDebug, onLoadFixture, onExitSandbox, onWipeSandbox, onExport, sandboxStats, onClose }) {
  const [pick, setPick] = useState('')
  const set = (changes) => setDebug((d) => ({ ...d, ...changes }))
  const setOverride = (key, changes) => set({ overrides: { ...debug.overrides, [key]: { ...debug.overrides[key], ...changes } } })
  const offset = debug.travel

  return (
    <section className="debug" aria-label="Debug menu">
      <header className="dbg-head">
        <h2>Debug</h2>
        <span className="muted small">
          {debug.sandbox && <b className="pill">Sandbox</b>}
          {offset !== 0 && <b className="pill">{shortDate(engineNow)} {time(new Date(engineNow).toISOString())}</b>}
        </span>
        <button type="button" className="sheet-close" aria-label="Close debug menu" onClick={onClose}>×</button>
      </header>

      <div className="dbg-scroll">
        <Section title="Breakdown (now)" open>
          <Breakdown result={result} />
        </Section>

        <Section title="Overrides">
          {SLIDERS.map(([key, label, max]) => {
            const o = debug.overrides[key]
            return (
              <div className="dbg-slider" key={key}>
                <input type="checkbox" checked={o.on} aria-label={`Override ${label}`} onChange={(e) => setOverride(key, { on: e.target.checked })} />
                <span>{label}</span>
                <input type="range" min="0" max={max} value={o.value} disabled={!o.on} aria-label={label} onChange={(e) => setOverride(key, { value: Number(e.target.value) })} />
                <output>{o.on ? o.value : 'auto'}</output>
              </div>
            )
          })}
        </Section>

        <Section title="Time travel">
          <p className="small muted">Moves the engine's now. Read only; nothing is written.</p>
          <div className="dbg-buttons">
            {JUMPS.map(([label, mins]) => (
              <button type="button" key={label} className="btn small" onClick={() => set({ travel: offset + mins * 60000 })}>{label}</button>
            ))}
          </div>
          <div className="dbg-buttons">
            <input type="datetime-local" value={pick} aria-label="Pick a time" onChange={(e) => setPick(e.target.value)} />
            <button type="button" className="btn small" disabled={!pick} onClick={() => set({ travel: new Date(pick).getTime() - Date.now() })}>Go</button>
            <button type="button" className="btn small" disabled={offset === 0} onClick={() => set({ travel: 0 })}>Live</button>
          </div>
          <p className="small muted">Engine time: {shortDate(engineNow)} {time(new Date(engineNow).toISOString())}{offset ? ` (${offset > 0 ? '+' : '−'}${minutesLeft(Math.abs(Math.round(offset / 60000))).replace(' left', '')})` : ' (live)'}</p>
        </Section>

        <Section title="Today's curve">
          <Curve points={result.curve} baseline={result.baseline} />
        </Section>

        <Section title="Show all timers">
          <label className="toggle">
            <span>Buffs and timers in the gauge<i className="muted">Silver rings, for checking.</i></span>
            <input type="checkbox" role="switch" checked={debug.showTimers} onChange={(e) => set({ showTimers: e.target.checked })} />
          </label>
        </Section>

        <Section title="Sandbox scenarios" open={debug.sandbox}>
          <p className="small muted">A separate database. Your real log is never touched.</p>
          <div className="dbg-buttons">
            <button type="button" className="btn small" onClick={() => onLoadFixture('right')}>Load right day</button>
            <button type="button" className="btn small" onClick={() => onLoadFixture('wrong')}>Load wrong day</button>
            <button type="button" className="btn small" disabled={!debug.sandbox} onClick={onExitSandbox}>Exit sandbox</button>
          </div>
          {sandboxStats && (
            <table className="dbg-table">
              <tbody>
                <tr><th>{sandboxStats.kind === 'right' ? 'Right' : 'Wrong'} day, {shortDate(sandboxStats.day)}</th><td /><td className="muted">expected</td></tr>
                <tr><th>Average</th><td>{fmt(sandboxStats.avg)}</td><td className="muted">{EXPECTED[sandboxStats.kind].avg.join(' to ')}</td></tr>
                <tr><th>Peak</th><td>{fmt(sandboxStats.peak)}</td><td className="muted">around {EXPECTED[sandboxStats.kind].peak}</td></tr>
                <tr><th>Low</th><td>{fmt(sandboxStats.low)}</td><td className="muted">{sandboxStats.kind === 'right' ? `around ${EXPECTED.right.low}` : '0 late at night'}</td></tr>
              </tbody>
            </table>
          )}
        </Section>

        <Section title="Constants">
          <label className="dbg-slider">
            <span />
            <span>K</span>
            <input type="range" min="10" max="100" value={debug.K} aria-label="K" onChange={(e) => set({ K: Number(e.target.value) })} />
            <output>{debug.K}</output>
          </label>
          <p className="small muted">Default 40. Memory only.</p>
        </Section>

        <Section title="Data">
          <div className="dbg-buttons">
            <button type="button" className="btn small" onClick={onExport}>Export entries (JSON)</button>
            <button type="button" className="btn small" onClick={onWipeSandbox}>Wipe sandbox</button>
          </div>
        </Section>
      </div>
    </section>
  )
}
