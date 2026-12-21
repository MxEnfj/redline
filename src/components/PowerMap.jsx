import { useEffect, useRef } from 'react'
import { clock, signedNum } from '../format'
import ForecastChart from './ForecastChart'

const RECOVERY = { stop: 'until you stop', sleep: 'until you sleep', eat: 'until you eat' }
const recoveryText = (r) => (r.type === 'clock' ? `back by ${clock(r.at)}` : RECOVERY[r.type])

function Line({ warn, label, children, detail }) {
  return (
    <li className={`map-line${warn ? ' warn' : ''}`}>
      <span className="map-mark" role="img" aria-label={warn ? 'Warning' : 'Fine'}>{warn ? '!' : '✓'}</span>
      <span className="map-text">
        {label && <span className="map-label">{label}</span>}
        <span className="map-main">{children}</span>
        {detail && <span className="muted map-detail">{detail}</span>}
      </span>
    </li>
  )
}

const Num = ({ children }) => <b className="map-num">{children}</b>

function Change({ d }) {
  if (d.kind === 'down') return <><Num>{signedNum(-d.drop)}</Num> by <Num>{clock(d.by)}</Num></>
  if (d.kind === 'up') return <>up to <Num>{d.to}</Num> by <Num>{clock(d.by)}</Num></>
  return <>stays at <Num>~{d.average}</Num></>
}

function Next({ w }) {
  const span = w.clipped ? <>until <Num>{clock(w.end + 1)}</Num></> : 'for the next 2h'
  if (w.stop) {
    return (
      <>
        <Line warn={w.warn} label="Keep going" detail={w.recovery && recoveryText(w.recovery)}><Change d={w} /></Line>
        <Line warn={w.stop.warn} label="Stop now">
          {w.stop.kind === 'up' ? <>back to <Num>{w.stop.to}</Num> by <Num>{clock(w.stop.by)}</Num></> : <Change d={w.stop} />}
        </Line>
      </>
    )
  }
  if (!w.warn || w.kind !== 'down') return <Line warn={w.warn}><Num>~{w.average}</Num> {span}</Line>
  return <Line warn detail={w.recovery && recoveryText(w.recovery)}><Change d={w} /></Line>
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
              <Line warn={f.morning.warn}>
                <Num>~{f.morning.power}</Num> at <Num>{clock(f.morning.at)}</Num>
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
                <li className="map-line trough" key={t.start}>
                  <Num>{clock(t.start)}</Num>
                  <Num>{signedNum(-t.drop)}</Num>
                  <span className="muted">{recoveryText(t.recovery)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </dialog>
  )
}
