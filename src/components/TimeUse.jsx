import { memo, useMemo, useState } from 'react'
import { dayLabel, span } from '../format'
import { slicesOf } from '../timeuse'
import { Segmented } from './Fields'

const R = 100
const at = (turn, r) => [Math.sin(turn * 2 * Math.PI) * r, -Math.cos(turn * 2 * Math.PI) * r].map((v) => Math.round(v * 100) / 100)
const wedge = (from, to) => {
  const [a, b] = [at(from, R), at(to, R)]
  return `M0 0L${a[0]} ${a[1]}A${R} ${R} 0 ${to - from > 0.5 ? 1 : 0} 1 ${b[0]} ${b[1]}Z`
}
const keyOf = (s) => (s.kind === 'thing' ? `t-${s.slot}` : `t-${s.kind}`)
// Around the pie by colour slot, so neighbours stay easy to tell apart; the greys close the circle.
const ORDER = { thing: 0, other: 10, untracked: 11, left: 12 }
const around = (slices) => [...slices].sort((a, b) => ORDER[a.kind] + (a.slot ?? 0) - ORDER[b.kind] - (b.slot ?? 0))
const pct = (share) => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`)

function Pie({ slices, picked, onPick }) {
  let turn = 0
  const parts = around(slices).map((s) => {
    const from = turn
    turn += s.share
    return { s, from, to: turn, mid: (from + turn) / 2 }
  })
  return (
    <svg className="t-pie" viewBox="-104 -104 208 208" role="img" aria-label={slices.map((s) => `${s.name} ${pct(s.share)}`).join(', ')}>
      {parts.map(({ s, from, to }) => {
        const props = { className: `${keyOf(s)}${picked && picked !== s.id ? ' dim' : ''}`, onClick: () => onPick(picked === s.id ? null : s.id) }
        return parts.length === 1 ? <circle key={s.id} r={R} {...props} /> : <path key={s.id} d={wedge(from, Math.min(to, 1))} {...props} />
      })}
      {parts.filter(({ s }) => s.emoji && s.share >= 0.05).map(({ s, mid }) => {
        const [x, y] = at(mid, s.share > 0.6 ? 45 : 70)
        return <text key={s.id} x={x} y={y}>{s.emoji}</text>
      })}
    </svg>
  )
}

/** One line per slice: how long, its share, and what's usual when `average` is given. */
function Rows({ slices, picked, onPick, average, time }) {
  return (
    <ul className="t-rows">
      {slices.map((s) => (
        <li key={s.id} className={picked === s.id ? 'on' : ''} onClick={onPick && (() => onPick(picked === s.id ? null : s.id))}>
          <i className={`t-key ${keyOf(s)}`} />
          <span className="t-name">
            {s.emoji ? `${s.emoji} ` : ''}{s.name}
            {average && s.kind !== 'left' && s.kind !== 'other' && <span className="t-usual">usually {span(average(s))} a day</span>}
          </span>
          <b>{time(s.mins)}</b>
          <span className="t-pct">{pct(s.share)}</span>
        </li>
      ))}
    </ul>
  )
}

const tracked = (day) => day.items.reduce((sum, x) => sum + x.mins, 0)

const Day = memo(function Day({ day, things, now }) {
  const [open, setOpen] = useState(false)
  const slices = useMemo(() => slicesOf(day, things), [day, things])
  return (
    <li>
      <button type="button" className="t-day" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="t-day-top">
          <b>{dayLabel(day.start, now)}</b>
          <span className="muted">{tracked(day) ? `${span(tracked(day))} tracked` : 'nothing tracked'}</span>
          <span className="chevron" aria-hidden="true">{open ? '−' : '+'}</span>
        </span>
        <span className="t-bar" aria-hidden="true">
          {around(slices).map((s) => <i key={s.id} className={keyOf(s)} style={{ flexGrow: s.mins }} />)}
        </span>
      </button>
      {open && <Rows slices={slices} time={span} />}
    </li>
  )
})

const PAGE = 14

/** Where the time went: a pie for today or all time, then every day as a list. `use` comes from timeUse. */
export default function TimeUse({ use, now }) {
  const [view, setView] = useState('today')
  const [picked, setPicked] = useState(null)
  const [limit, setLimit] = useState(PAGE)
  const today = view === 'today'
  const bucket = today ? use.days[0] : use.all
  const slices = useMemo(() => slicesOf(bucket, use.things), [bucket, use.things])
  const perDay = (mins) => span(mins * use.all.perDay)
  // "Usual" only means something once there's another day to compare with.
  const usual = today && use.days.length > 1
    ? (s) => (s.kind === 'untracked' ? use.all.untracked : use.all.items.find((x) => x.id === s.id)?.mins ?? 0) * use.all.perDay
    : null
  return (
    <section className="h-card t-card">
      <header>
        <h2>Where the time went</h2>
        <span className="h-when">{today ? 'Today' : 'Average day'}</span>
      </header>
      <Segmented name="time-view" options={[['today', 'Today'], ['all', 'All time']]} value={view} onChange={(v) => { setView(v); setPicked(null) }} />
      <Pie slices={slices} picked={picked} onPick={setPicked} />
      <Rows slices={slices} picked={picked} onPick={setPicked} average={usual} time={today ? span : perDay} />
      <p className="t-note">Only timers have a length, so meals, coffee and taps count as untracked. With two timers running, the one started last gets the time.</p>
      <h3>Day by day</h3>
      <ul className="t-days">
        {use.days.slice(0, limit).map((day) => <Day key={day.start} day={day} things={use.things} now={now} />)}
      </ul>
      {use.days.length > limit && <button type="button" className="btn wide" onClick={() => setLimit(limit + PAGE)}>Show older</button>}
    </section>
  )
}
