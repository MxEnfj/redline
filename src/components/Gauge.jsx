import { derive, formatDiff } from '../scores'
import { useLongPress, useTween } from '../hooks'

const MAX = 130
const CX = 195
const CY = 190
const R_SCALE = 150
const R_TRIANGLE = 155
const R_LABEL = 183
const R_ARC = 119

const angle = (v) => -135 + (v / MAX) * 270
const point = (r, v) => {
  const a = (angle(v) * Math.PI) / 180
  return [CX + r * Math.sin(a), CY - r * Math.cos(a)]
}
const arc = (r, from, to) => {
  const large = angle(to) - angle(from) > 180 ? 1 : 0
  return `M${point(r, from)}A${r} ${r} 0 ${large} 1 ${point(r, to)}`
}

const TICKS = Array.from({ length: 27 }, (_, i) => i * 5)
const LABELS = Array.from({ length: 11 }, (_, i) => i * 10)

function Arc({ from, to, ...props }) {
  return to - from > 0.01 ? <path d={arc(R_ARC, from, to)} {...props} /> : null
}

export default function Gauge({ livePower, avgPower, baseline, actionScore, onLongPress }) {
  const v = useTween({ livePower, avgPower, baseline, actionScore })
  const { baselineDiff } = derive({ livePower, avgPower, baseline, actionScore })
  const press = useLongPress(onLongPress, { ms: 1000 })

  const solidTo = Math.min(v.actionScore, v.avgPower)
  const pinned = Math.round(v.actionScore - MAX)

  return (
    <svg
      className="gauge"
      viewBox="0 0 390 328"
      role="img"
      aria-label={`Power ${livePower}, baseline ${baseline}, Action Score ${actionScore}, average Power ${avgPower}`}
    >
      {/* Scale */}
      <path d={arc(R_SCALE, 0, 100)} className="g-ring" />
      <path d={arc(R_SCALE, 100, MAX)} className="g-ring g-ring-red" />
      {TICKS.map((t) => {
        const major = t % 10 === 0
        const [x1, y1] = point(R_SCALE - 2, t)
        const [x2, y2] = point(R_SCALE - (major ? 14 : 8), t)
        return <line key={t} {...{ x1, y1, x2, y2 }} className={`g-tick${major ? ' major' : ''}${t >= 100 ? ' red' : ''}`} />
      })}
      {LABELS.map((l) => {
        const [x, y] = point(R_LABEL, l)
        return <text key={l} x={x} y={y} className="g-label">{l}</text>
      })}

      {/* Action Score against today's average Power */}
      <path d={arc(R_ARC, 0, MAX)} className="g-track" />
      <path d={arc(R_ARC, 100, MAX)} className="g-track g-track-red" />
      <Arc from={solidTo} to={Math.min(v.avgPower, MAX)} className="g-unused" />
      <Arc from={0} to={solidTo} className="g-action" />
      <Arc from={v.avgPower} to={Math.min(v.actionScore, MAX)} className="g-overwork" />
      {pinned > 0 && <text x={CX + 74} y={CY + 108} className="g-pinned">+{pinned}</text>}

      {/* Baseline */}
      <path
        d={`M${CX} ${CY - R_TRIANGLE}l-6 -10.5h12z`}
        transform={`rotate(${angle(v.baseline)} ${CX} ${CY})`}
        className={`g-triangle${v.livePower > v.baseline ? ' red' : ''}`}
      />

      {/* Needle */}
      <g transform={`rotate(${angle(v.livePower)} ${CX} ${CY})`} className="g-needle">
        <path d={`M${CX - 2.6} ${CY + 14}L${CX - 1.3} ${CY - 141}h2.6L${CX + 2.6} ${CY + 14}z`} />
      </g>
      <circle cx={CX} cy={CY} r="9" className="g-hub" />

      {/* Center, long press opens the test panel */}
      <g {...press} className="g-center">
        <rect x={CX - 66} y={CY + 22} width="132" height="74" fill="transparent" />
        <text x={CX} y={CY + 66} className="g-power">{Math.round(v.livePower)}</text>
        <text x={CX} y={CY + 89} className={`g-diff${livePower >= baseline ? '' : ' below'}`}>
          {formatDiff(baselineDiff)}
        </text>
      </g>
    </svg>
  )
}
