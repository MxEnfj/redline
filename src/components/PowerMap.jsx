import { useEffect, useRef } from 'react'
import { clock, signedNum, span } from '../format'
import ForecastChart from './ForecastChart'

const RECOVERY = { stop: 'until you stop', sleep: 'until you sleep', eat: 'until you eat' }
const recoveryText = (r) => (r.type === 'clock' ? `back by ${clock(r.at)}` : RECOVERY[r.type])

const Points = ({ value }) => <b className={`map-num${value < 0 ? ' neg' : ''}`}>{signedNum(value)}</b>

/** A card row that opens to show what moves Power, strongest first, and how it adds up. */
function Row({ className = '', why, children }) {
  return (
    <li>
      <details className="why">
        <summary className={`map-line ${className}`}>
          {children}
          <span className="why-hint">Why?<i aria-hidden="true">›</i></span>
        </summary>
        <ul className="why-list">
          {why.start && (
            <li><span>😴</span><span>{span(why.start.sleepMins)} of sleep</span><b className="map-num">{why.start.peak}</b></li>
          )}
          {why.lines.map((c) => (
            <li key={c.id}>
              <span>{c.emoji}</span>
              <span>{c.name}{c.at && <i className="muted"> {c.gradual ? 'by' : 'at'} {clock(c.at)}</i>}</span>
              <Points value={c.points} />
            </li>
          ))}
          {!why.start && !why.lines.length && <li className="muted">Nothing changes your Power in this stretch.</li>}
          <li className="why-net">
            <span />
            <span>{why.start ? 'Power' : `Net by ${clock(why.to)}`}</span>
            {why.start ? <b className="map-num">{why.total}</b> : <Points value={why.net} />}
          </li>
        </ul>
      </details>
    </li>
  )
}

function Line({ warn, label, children, detail, why }) {
  return (
    <Row className={warn ? 'warn' : ''} why={why}>
      <span className="map-mark" role="img" aria-label={warn ? 'Warning' : 'Fine'}>{warn ? '!' : '✓'}</span>
      <span className="map-text">
        {label && <span className="map-label">{label}</span>}
        <span className="map-main">{children}</span>
        {detail && <span className="muted map-detail">{detail}</span>}
      </span>
    </Row>
  )
}

const Num = ({ children }) => <b className="map-num">{children}</b>

function Change({ d }) {
  if (d.kind === 'down') return <><Num>{signedNum(-d.drop)}</Num> by <Num>{clock(d.by)}</Num></>
  if (d.kind === 'up') return <>up to <Num>{d.to}</Num> by <Num>{clock(d.by)}</Num></>
  return <>stays at <Num>{d.average}</Num></>
}

function Next({ w }) {
  const span = w.clipped ? <>until <Num>{clock(w.end + 1)}</Num></> : 'for the next 2h'
  if (w.stop) {
    return (
      <>
        <Line warn={w.warn} label="Keep going" why={w.why} detail={w.recovery && recoveryText(w.recovery)}><Change d={w} /></Line>
        <Line warn={w.stop.warn} label="Stop now" why={w.stop.why}>
          {w.stop.kind === 'up' ? <>back to <Num>{w.stop.to}</Num> by <Num>{clock(w.stop.by)}</Num></> : <Change d={w.stop} />}
        </Line>
      </>
    )
  }
  if (!w.warn || w.kind !== 'down') return <Line warn={w.warn} why={w.why}><Num>{w.average}</Num> {span}</Line>
  return <Line warn why={w.why} detail={w.recovery && recoveryText(w.recovery)}><Change d={w} /></Line>
}

/** Full screen: the forecast chart, the two fixed checks and later troughs. */
export default function PowerMap({ f, windowMins, sleepLabel, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const hours = windowMins % 60 ? `${windowMins}m` : `${windowMins / 60}h`

  return (
    <dialog ref={ref} className="survey power-map" aria-label="Power map" onCancel={(e) => { e.preventDefault(); onClose() }}>
      <header className="survey-head">
        <h2 tabIndex={-1} autoFocus>Power map</h2>
        <span className="muted">{f.asleep ? 'Asleep' : f.past ? `Past your ${sleepLabel} sleep time` : `Now until ${sleepLabel}`}</span>
        <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>×</button>
      </header>

      <div className="survey-body">
        {f.asleep ? <p className="map-asleep muted">Asleep. The chart comes back when you wake up.</p> : <ForecastChart f={f} />}

        {f.window && (
          <section>
            <h3>Next {hours}</h3>
            <ul className="map-card"><Next w={f.window} /></ul>
          </section>
        )}

        {f.morning && (
          <section>
            <h3>Tomorrow morning</h3>
            <ul className="map-card">
              <Line warn={f.morning.warn} why={f.morning.why}>
                <Num>{f.morning.power}</Num> at <Num>{clock(f.morning.at)}</Num>
                {f.morning.warn && <> (<Num>{signedNum(f.morning.gap)}</Num> vs baseline)</>}
              </Line>
            </ul>
          </section>
        )}

        {f.troughs.length > 0 && (
          <section>
            <h3>Other troughs</h3>
            <ul className="map-card">
              {f.troughs.map((t) => (
                <Row className="trough" key={t.start} why={t.why}>
                  <Num>{clock(t.start)}</Num>
                  <Num>{signedNum(-t.drop)}</Num>
                  <span className="muted">{recoveryText(t.recovery)}</span>
                </Row>
              ))}
            </ul>
          </section>
        )}
      </div>
    </dialog>
  )
}
