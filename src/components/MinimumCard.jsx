import { clock, span } from '../format'

const WHY = {
  late: () => 'Past the end of your day',
  ending: (a) => `Your day ends in ${span(a.left)}`,
  power: (a) => `Power drops to ${a.power.to} by ${clock(a.power.at)}`,
}

/** Output actions still under their minimum. Quiet for most of the day, red once time or energy runs short. */
export default function MinimumCard({ alert, onOpen }) {
  const { rows, urgent, reason, left } = alert
  return (
    <button type="button" className={`min-card${urgent ? ' urgent' : ''}`} onClick={onOpen}>
      <span className="min-head">
        <b>{urgent && '⚠ '}Below minimum</b>
        <span>{urgent ? WHY[reason](alert) : `${span(left)} left today`}</span>
      </span>
      <span className="min-list">
        {rows.map((r) => (
          <span key={r.action.id}>{r.action.emoji} <span className="min-name">{r.action.name}</span> <b>{r.done}/{r.min}</b></span>
        ))}
      </span>
    </button>
  )
}
