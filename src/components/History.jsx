import { useState } from 'react'
import { countUp, dayKey, dayLabel, duration, gainPct, signedNum, sizeLabel, span, time } from '../format'
import { useNow } from '../hooks'
import { isOutput } from '../output'
import { FEELINGS, PART_1, PART_2, hasPart2, signed } from '../mood'

const PAGE = 100

/** What the entry is doing to Power now, and for how long. Blank once it's over. */
function Modifier({ mod }) {
  if (!mod) return null
  const { value, left, running, note } = mod
  const small = running ? 'running' : note ?? (left != null ? span(left) : '')
  return (
    <span className="mod">
      <b className={value < 0 ? 'neg' : ''}>{value == null ? '' : `${signedNum(value)}⚡`}</b>
      {small && <small>{small}</small>}
    </span>
  )
}

/** What an output entry added to the Action Score. */
function Gain({ gain }) {
  if (!gain) return null
  const small = gain.voided ? 'reset' : gain.note
  return (
    <span className="mod">
      <b>{gain.voided ? <s>{gainPct(gain.gain)}🎯</s> : `${gainPct(gain.gain)}🎯`}</b>
      {small && <small>{small}</small>}
    </span>
  )
}

function details(e) {
  if (e.type === 'timed') return `${time(e.start)} to ${time(e.end)} · ${duration(e.start, e.end)}`
  if (e.type === 'sized') return `${time(e.start)} · ${sizeLabel(e.size)}`
  if (e.quantity > 1) return `${time(e.start)} · ×${e.quantity}`
  return time(e.start)
}

function Timers({ entries, mods, gains, onEdit, onEnd }) {
  const now = useNow(1000)
  return (
    <ul className="timers">
      {entries.map((e) => {
        const day = dayLabel(e.start, now)
        return (
          <li key={e.id}>
            <button type="button" className="timer" onClick={() => onEdit(e)}>
              <span className="row-emoji">{e.emoji}</span>
              <span className="timer-text">
                <span className="row-name">{e.name}</span>
                <span className="muted">
                  {day === 'Today' ? '' : `${day} `}{time(e.start)}
                  {mods[e.id]?.value ? <b className={mods[e.id].value < 0 ? 'neg' : 'pos'}> · {signedNum(mods[e.id].value)}⚡</b> : null}
                  {isOutput(e) && gains[e.id] ? <b className="pos"> · {gainPct(gains[e.id].gain)}🎯</b> : null}
                </span>
              </span>
              <span className="timer-count">
                {[...countUp(e.start, now)].map((c, i) => <i key={i} className={c === ':' ? 'colon' : ''}>{c}</i>)}
              </span>
            </button>
            <button type="button" className="btn end" aria-label={`End ${e.name}`} onClick={() => onEnd(e)}>End</button>
          </li>
        )
      })}
    </ul>
  )
}

function CheckRow({ entry, mod, onEdit }) {
  const [open, setOpen] = useState(false)
  const a = entry.answers ?? {}
  const questions = [...PART_1, ...(hasPart2(a) ? PART_2 : [])]
  return (
    <>
      <button type="button" className="row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="row-emoji">{entry.emoji}</span>
        <span><span className="row-name">{entry.name}</span> <span className="muted">· {time(entry.start)}</span></span>
        <Modifier mod={mod} />
        <span className="chevron" aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="answers">
          <dl>
            {questions.map((q) => (
              <div key={q.id}><dt>{q.short}</dt><dd>{signed(a[q.id] ?? 0)}</dd></div>
            ))}
            <div><dt>Feeling</dt><dd>{FEELINGS.find(([id]) => id === a.emotion)?.[1] ?? '—'}</dd></div>
          </dl>
          <button type="button" className="btn" onClick={() => onEdit(entry)}>Edit</button>
        </div>
      )}
    </>
  )
}

function NoteRow({ entry, onEdit }) {
  return (
    <button type="button" className="row" onClick={() => onEdit(entry)}>
      <span className="row-emoji">{entry.emoji}</span>
      <span className="note-row">
        <span className="row-name">{entry.name}</span> <span className="muted">· {time(entry.start)}</span>
        {entry.text && <span className="note-text">{entry.text}</span>}
      </span>
    </button>
  )
}

/** `entries` comes newest first. */
export default function History({ entries, mods = {}, gains = {}, onEdit, onEnd }) {
  const now = useNow(60000)
  const [limit, setLimit] = useState(PAGE)
  const running = entries.filter((e) => e.type === 'timed' && e.end === null)
  const logged = entries.filter((e) => !running.includes(e))

  const days = []
  for (const e of logged.slice(0, limit)) {
    const key = dayKey(e.start)
    if (days.at(-1)?.key !== key) days.push({ key, label: dayLabel(e.start, now), entries: [] })
    days.at(-1).entries.push(e)
  }

  return (
    <section className="history" aria-label="History">
      {running.length > 0 && <Timers entries={running} mods={mods} gains={gains} onEdit={onEdit} onEnd={onEnd} />}
      {entries.length === 0 && <p className="empty">Nothing logged yet.</p>}
      {days.map((day) => (
        <div key={day.key}>
          <h2>{day.label}</h2>
          <ul>
            {day.entries.map((e) => (
              <li key={e.id}>
                {e.type === 'note' ? <NoteRow entry={e} onEdit={onEdit} /> : e.type === 'check' ? <CheckRow entry={e} mod={mods[e.id]} onEdit={onEdit} /> : (
                <button type="button" className={`row${e.voided ? ' voided' : ''}`} onClick={() => onEdit(e)}>
                  <span className="row-emoji">{e.emoji}</span>
                  <span><span className="row-name">{e.name}</span> <span className="muted">· {details(e)}</span></span>
                  {isOutput(e) ? <Gain gain={gains[e.id]} /> : <Modifier mod={mods[e.id]} />}
                </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {logged.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit(limit + PAGE)}>Show older</button>
      )}
    </section>
  )
}
