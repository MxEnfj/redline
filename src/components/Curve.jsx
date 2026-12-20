import { useState } from 'react'
import { time } from '../format'

const W = 340
const H = 150
const PAD = { l: 26, r: 8, t: 8, b: 20 }

/** Power per minute since waking. One series: a silver line, the baseline dashed, a crosshair on touch. */
export default function Curve({ points, baseline }) {
  const [hover, setHover] = useState(null)
  if (points.length < 2) return <p className="muted small">Not enough minutes since waking yet.</p>

  const t0 = points[0][0]
  const t1 = points.at(-1)[0]
  const x = (m) => PAD.l + ((m - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r)
  const y = (p) => PAD.t + (1 - p / 100) * (H - PAD.t - PAD.b)
  const step = Math.max(1, Math.floor(points.length / 400))
  const d = points.filter((_, i) => i % step === 0 || i === points.length - 1).map(([m, p], i) => `${i ? 'L' : 'M'}${x(m).toFixed(1)} ${y(p).toFixed(1)}`).join('')
  const hours = []
  const every = Math.max(1, Math.ceil((t1 - t0) / 60 / 6)) * 60 // at most about 6 time labels
  for (let m = Math.ceil(t0 / 60) * 60; m <= t1; m += every) hours.push(m)

  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const m = t0 + ((((e.clientX - box.left) / box.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0)
    const i = Math.min(points.length - 1, Math.max(0, Math.round(m - t0)))
    setHover(points[i] ?? null)
  }

  return (
    <figure className="curve">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Power since waking, from ${points[0][1]} to ${points.at(-1)[1]} now`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 25, 50, 75, 100].map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(p)} y2={y(p)} className="c-grid" />
            <text x={PAD.l - 5} y={y(p)} className="c-axis" textAnchor="end">{p}</text>
          </g>
        ))}
        {hours.map((m) => (
          <text key={m} x={x(m)} y={H - 5} className="c-axis" textAnchor="middle">{time(new Date(m * 60000).toISOString())}</text>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(baseline)} y2={y(baseline)} className="c-baseline" />
        <path d={d} className="c-line" />
        {hover && (
          <g>
            <line x1={x(hover[0])} x2={x(hover[0])} y1={PAD.t} y2={H - PAD.b} className="c-cross" />
            <circle cx={x(hover[0])} cy={y(hover[1])} r="4" className="c-dot" />
          </g>
        )}
      </svg>
      <figcaption className="muted small">
        {hover ? `${time(new Date(hover[0] * 60000).toISOString())} · Power ${hover[1]}` : `Dashed line: baseline ${Math.round(baseline)}. Touch the chart to read a minute.`}
      </figcaption>
    </figure>
  )
}
