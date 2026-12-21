import { useState } from 'react'
import { EXPECTED } from '../fixtures'
import { FORECAST } from '../forecast'
import { CHART } from '../history'
import { clock, minuteLabel, minutesLeft, shortDate, time, toInput } from '../format'
import Curve from './Curve'
import OutputDebug from './OutputDebug'
import ProtocolDebug from './ProtocolDebug'

const SLIDERS = [
  ['livePower', 'Live Power', 100],
  ['avgPower', 'Avg Power', 100],
  ['baseline', 'Baseline', 100],
  ['actionScore', 'Action Score', 200],
]
const JUMPS = [['−1d', -1440], ['−1h', -60], ['−15m', -15], ['+15m', 15], ['+1h', 60], ['+1d', 1440]]
const HOURS = [14, 23, 26] // 26 is 02:00 the next night
const CONDITIONS = ['Next hour', 'Next 2h', 'Tomorrow']
const FORCE = [['Auto', null], ['On', true], ['Off', false]]
const LIMITS = [
  ['hourDrop', '! next hour', 50], ['windowDrop', '! next 2h', 80], ['windowMins', 'Window min', 360],
  ['morningGap', '! tomorrow', 80], ['recoverWithin', 'Recovered', 50],
]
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

function HistoryTools({ engineNow, sandbox, set, onLoadFake, onWipe }) {
  const [days, setDays] = useState('90')
  const [when, setWhen] = useState('')
  const n = Number(days)
  const ok = Number.isInteger(n) && n >= 2 && n <= 730
  return (
    <>
      <p className="small muted">Made up days, in the sandbox only. Replaces what's in the sandbox, never your real log.</p>
      <div className="dbg-buttons">
        <input type="number" inputMode="numeric" min="2" max="730" value={days} aria-label="Days of fake history" onChange={(e) => setDays(e.target.value)} />
        <button type="button" className="btn small" disabled={!ok} onClick={() => onLoadFake(n)}>Generate days</button>
        <button type="button" className="btn small" disabled={!sandbox} onClick={onWipe}>Clear fake history</button>
      </div>
      {!ok && <p className="small muted">2 to 730 days.</p>}
      <p className="small muted">Jump the Last 24h chart to a time, up to {CHART.backDays} days back.</p>
      <div className="dbg-buttons">
        <input type="datetime-local" value={when} max={toInput(new Date(engineNow).toISOString())} aria-label="Time to jump to" onChange={(e) => setWhen(e.target.value)} />
        <button type="button" className="btn small" disabled={!when} onClick={() => set({ tab: 1, jump: { m: Math.floor(Date.parse(when) / 60000) } })}>Jump</button>
      </div>
    </>
  )
}

function Forecast({ cast, debug, set, setDebug, travelTo }) {
  const [raw, setRaw] = useState(false)
  const c = debug.forecast
  const change = (changes) => set({ forecast: { ...c, ...changes } })
  const jump = (h) => {
    const d = new Date()
    travelTo(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime())
  }
  return (
    <>
      <p className="small muted">Jump to an hour (moves the engine's now, like Time travel).</p>
      <div className="dbg-buttons">
        {HOURS.map((h) => <button type="button" key={h} className="btn small" onClick={() => jump(h)}>{minuteLabel((h % 24) * 60)}</button>)}
        <button type="button" className="btn small" disabled={debug.travel === 0} onClick={() => set({ travel: 0 })}>Live</button>
      </div>
      {CONDITIONS.map((label, i) => (
        <div className="dbg-force" key={label}>
          <span>! {label}</span>
          <span className="dbg-buttons" role="group" aria-label={`Force ${label}`}>
            {FORCE.map(([name, value]) => (
              <button type="button" key={name} className="btn small" aria-pressed={debug.force[i] === value} onClick={() => setDebug((d) => ({ ...d, force: d.force.map((f, j) => (j === i ? value : f)) }))}>{name}</button>
            ))}
          </span>
          <output>{cast.conditions[i] ? '!' : '✓'}</output>
        </div>
      ))}
      <label className="dbg-force">
        <span>Sleep time</span>
        <input type="time" value={minuteLabel(c.sleepTime)} onChange={(e) => {
          const [h, m] = e.target.value.split(':').map(Number)
          if (Number.isFinite(h) && Number.isFinite(m)) change({ sleepTime: h * 60 + m })
        }} />
      </label>
      {LIMITS.map(([key, label, max]) => (
        <label className="dbg-slider" key={key}>
          <span />
          <span>{label}</span>
          <input type="range" min={key === 'windowMins' ? 30 : 0} step={key === 'windowMins' ? 30 : 1} max={max} value={c[key]} onChange={(e) => change({ [key]: Number(e.target.value) })} />
          <output>{c[key]}</output>
        </label>
      ))}
      <div className="dbg-buttons">
        <button type="button" className="btn small" onClick={() => set({ forecast: FORECAST, force: [null, null, null] })}>Reset forecast settings</button>
      </div>
      <label className="toggle">
        <span>Raw forecast<i className="muted">Every minute until sleep time.</i></span>
        <input type="checkbox" role="switch" checked={raw} onChange={(e) => setRaw(e.target.checked)} />
      </label>
      {raw && (cast.curve.length ? (
        <div className="dbg-raw">
          <table className="dbg-table">
            <thead><tr><th>Minute</th><th>Power</th></tr></thead>
            <tbody>{cast.curve.map(([m, p]) => <tr key={m}><td>{clock(m)}</td><td>{p}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <p className="small muted">Asleep: nothing to show.</p>)}
    </>
  )
}

export default function DebugPanel({ result, cast, output, protocols, onOpenSandbox, onSwitchPlan, engineNow, debug, setDebug, onLoadFixture, onLoadFake, onExitSandbox, onWipeSandbox, onExport, sandboxStats, onClose }) {
  const [pick, setPick] = useState('')
  const set = (changes) => setDebug((d) => ({ ...d, ...changes }))
  const setOverride = (key, changes) => set({ overrides: { ...debug.overrides, [key]: { ...debug.overrides[key], ...changes } } })
  const offset = debug.travel
  // Measured from the minute on screen, so the picked time is exactly what shows.
  const travelTo = (ms) => set({ travel: ms - (engineNow - offset) })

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

        <Section title="Output (today)">
          <OutputDebug
            output={output} engineNow={engineNow} sandbox={debug.sandbox} weekday={debug.weekday}
            onWeekday={(weekday) => set({ weekday })} onSandbox={onOpenSandbox} onSwitch={onSwitchPlan}
          />
        </Section>

        <Section title="Protocols">
          <p className="small muted">Live, at the engine's time (Time travel moves it). Overrides feed the conditions too.</p>
          <ProtocolDebug {...protocols} />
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
            <button type="button" className="btn small" disabled={!pick} onClick={() => travelTo(new Date(pick).getTime())}>Go</button>
            <button type="button" className="btn small" disabled={offset === 0} onClick={() => set({ travel: 0 })}>Live</button>
          </div>
          <p className="small muted">Engine time: {shortDate(engineNow)} {time(new Date(engineNow).toISOString())}{offset ? ` (${offset > 0 ? '+' : '−'}${minutesLeft(Math.abs(Math.round(offset / 60000))).replace(' left', '')})` : ' (live)'}</p>
        </Section>

        <Section title="Forecast">
          <Forecast cast={cast} debug={debug} set={set} setDebug={setDebug} travelTo={travelTo} />
        </Section>

        <Section title="Today's curve">
          <Curve points={result.curve} baseline={result.baseline} />
        </Section>

        <Section title="History charts">
          <HistoryTools engineNow={engineNow} sandbox={debug.sandbox} set={set} onLoadFake={onLoadFake} onWipe={onWipeSandbox} />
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
            <button type="button" className="btn small" disabled={debug.sandbox} onClick={onOpenSandbox}>Open sandbox</button>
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
