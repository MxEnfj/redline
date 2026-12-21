import { useState } from 'react'
import { clock } from '../format'
import { ACT_LINE } from '../scores'

const W = 360
const H = 220
const PAD = { l: 28, r: 36, t: 14, b: 22 }

/** Forecast Power from now to sleep time. Silver line, warned drops in red, a fixed ACT / REST line, the baseline dotted. */
export default function ForecastChart({ f }) {
  const [hover, setHover] = useState(null)
  const { curve, baseline, red } = f
  const t0 = f.nowM
  const t1 = Math.max(curve.at(-1)[0] + 1, t0 + 1)
  const x = (m) => PAD.l + ((m - t0) / (t1 - t0)) * (W - PAD.l - PAD.r)
  const y = (p) => PAD.t + (1 - p / 100) * (H - PAD.t - PAD.b)
  const path = (points) => points.map(([m, p], i) => `${i ? 'L' : 'M'}${x(m).toFixed(1)} ${y(p).toFixed(1)}`).join('')

  const hours = []
  const every = [60, 120, 180, 240, 360].find((e) => (t1 - t0) / e <= 6) ?? 480
  // Labels sit on whole local hours, skipping any too close to the edges.
  const midnight = new Date(t0 * 60000).setHours(0, 0, 0, 0) / 60000
  for (let m = midnight; m <= t1; m += every) if (m >= t0) hours.push(m)

  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const m = t0 + ((((e.clientX - box.left) / box.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0)
    setHover(Math.min(curve.length - 1, Math.max(0, Math.round(m - t0))))
  }
  const at = hover === null ? null : curve[Math.min(hover, curve.length - 1)]
  const nowAbove = f.power < 88

  return (
    <figure className="forecast">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Forecast Power from ${f.power} now to ${curve.at(-1)[1]} at ${clock(t1)}. Act above ${ACT_LINE}, rest below. Power baseline ${baseline}.`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 25, 50, 75, 100].map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(p)} y2={y(p)} className="c-grid" />
            <text x={PAD.l - 6} y={y(p)} className="f-axis" textAnchor="end">{p}</text>
          </g>
        ))}
        {hours.map((m) => (
          <text key={m} x={x(m)} y={H - 7} className="f-axis" textAnchor="middle">{clock(m)}</text>
        ))}

        <line x1={PAD.l} x2={W - PAD.r} y1={y(baseline)} y2={y(baseline)} className="f-baseline" />
        <line x1={PAD.l} x2={W - PAD.r + 4} y1={y(ACT_LINE)} y2={y(ACT_LINE)} className="f-act" />
        <text x={W - PAD.r + 5} y={y(ACT_LINE) - 9} className="f-zone">ACT</text>
        <text x={W - PAD.r + 5} y={y(ACT_LINE) + 9} className="f-zone rest">REST</text>

        <path d={path(curve)} className="c-line" />
        {red && <path d={path(curve.slice(red[0] - t0, red[1] - t0 + 1))} className="c-line f-red" />}

        {at && (
          <g>
            <line x1={x(at[0])} x2={x(at[0])} y1={PAD.t} y2={H - PAD.b} className="c-cross" />
            <circle cx={x(at[0])} cy={y(at[1])} r="4" className="c-dot" />
          </g>
        )}

        <circle cx={x(t0)} cy={y(f.power)} r="4.5" className="c-dot" />
        <text x={x(t0) + 8} y={y(f.power) + (nowAbove ? -11 : 15)} className="f-now">
          {f.power}<tspan dx="4" className="f-now-word">now</tspan>
        </text>
      </svg>
      <figcaption className="muted small">
        <span className="f-key"><i />Power baseline {baseline}</span>
        {at ? `${clock(at[0])} · Power ${at[1]}` : 'If you log nothing more. Touch the chart to read a minute.'}
      </figcaption>
    </figure>
  )
}
