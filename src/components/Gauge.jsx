import { useEffect, useRef } from 'react'
import { derive, formatDiff } from '../scores'
import { useLongPress, useTween } from '../hooks'

const MAX = 130
const CX = 195
const CY = 190
const R_SCALE = 150
const R_TRIANGLE = 155
const R_LABEL = 183
const R_ARC = 119
const DEG_PER_UNIT = 270 / MAX
const INTRO_MS = 1100
const ICONS = 5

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
const LABELS = Array.from({ length: MAX / 10 + 1 }, (_, i) => i * 10) // 0 to 130; past 100 is the red zone

function Arc({ from, to, ...props }) {
  return to - from > 0.01 ? <path d={arc(R_ARC, from, to)} {...props} /> : null
}

/**
 * Idle needle tremor: slow and lazy at low Power, faster as it rises, frantic but tiny near 100.
 * Drawn straight onto the element, so it never re-renders the gauge.
 */
function useTremor(ref, power, on) {
  const phase = useRef(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.removeAttribute('transform')
      return
    }
    const p = Math.min(100, Math.max(0, power)) / 100
    const hz = 0.8 * 20 ** p // 0.8 Hz at 0, about 3.6 at 50, 8.8 at 80, 16 at 100
    const amplitude = (0.85 - 0.5 * p) * DEG_PER_UNIT // under 2 degrees, under 1 near the top
    let last = performance.now()
    let ramp = 0
    let frame = requestAnimationFrame(function step(t) {
      const dt = Math.min(0.1, (t - last) / 1000)
      last = t
      ramp = Math.min(1, ramp + dt * 1.5)
      phase.current += dt * hz * 2 * Math.PI
      const x = phase.current
      const j = amplitude * ramp * (0.62 * Math.sin(x) + 0.38 * Math.sin(x * 1.73 + 1.3))
      el.setAttribute('transform', `rotate(${j.toFixed(3)} ${CX} ${CY})`)
      frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [ref, Math.round(power), on])
}

function EffectIcons({ effects, timers, onOpen }) {
  const items = [
    ...[...effects].sort((a, b) => a.value - b.value).map((e) => ({ ...e, silver: e.value > 0 })),
    ...[...timers].filter((t) => t.value).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).map((t) => ({ ...t, silver: true })),
  ]
  if (!items.length) return null
  const shown = items.slice(0, ICONS)
  const extra = items.length - shown.length
  const count = shown.length + (extra ? 1 : 0)
  const x = (i) => CX + (i - (count - 1) / 2) * 34
  const y = CY + 118
  return (
    <g
      className="g-effects"
      role="button"
      tabIndex={0}
      aria-label={`${items.length} active effects. Open the list.`}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen()}
    >
      <rect x={x(0) - 18} y={y - 18} width={count * 34 + 2} height="50" fill="transparent" />
      {shown.map((p, i) => (
        <g key={p.key}>
          <circle cx={x(i)} cy={y} r="14" className={p.silver ? 'g-ring silver' : 'g-ring'} />
          <text x={x(i)} y={y + 1} className="g-emoji">{p.emoji}</text>
          <text x={x(i)} y={y + 25} className={p.silver && p.value > 0 ? 'g-effect-value silver' : 'g-effect-value'}>
            {p.value > 0 ? `+${p.value}` : p.value}
          </text>
        </g>
      ))}
      {extra > 0 && (
        <g>
          <circle cx={x(count - 1)} cy={y} r="14" className="g-ring more" />
          <text x={x(count - 1)} y={y + 1} className="g-more">+{extra}</text>
        </g>
      )}
    </g>
  )
}

export default function Gauge({ livePower, avgPower, baseline, actionScore, asleep, recovery, intro, effects = [], timers = [], onLongPress, onEffects }) {
  const real = { livePower, avgPower, baseline, actionScore }
  // Before the opening animation starts, everything waits at zero.
  const target = intro === 0 ? { ...real, livePower: 0, avgPower: 0, actionScore: 0 } : real
  const v = useTween(target, 400, { restartKey: intro, from: { livePower: 0, avgPower: 0, actionScore: 0 }, restartMs: INTRO_MS })
  const { baselineDiff } = derive(real)
  const press = useLongPress(onLongPress, { ms: 1000 })
  const tremor = useRef(null)
  const settled = intro > 0 && Math.abs(v.livePower - livePower) < 0.5
  useTremor(tremor, livePower, settled && !asleep && !recovery)

  const solidTo = Math.min(v.actionScore, v.avgPower)
  const pinned = Math.round(v.actionScore - MAX)

  return (
    <svg
      className={`gauge${asleep ? ' asleep' : ''}`}
      viewBox="0 0 390 346"
      role="img"
      aria-label={`Power ${livePower}${asleep ? ', asleep' : ''}, baseline ${baseline}, Action Score ${actionScore}, average Power ${avgPower}`}
    >
      {/* Scale */}
      <path d={arc(R_SCALE, 0, 100)} className="g-scale" />
      <path d={arc(R_SCALE, 100, MAX)} className="g-scale g-scale-red" />
      {TICKS.map((t) => {
        const major = t % 10 === 0
        const [x1, y1] = point(R_SCALE - 2, t)
        const [x2, y2] = point(R_SCALE - (major ? 14 : 8), t)
        return <line key={t} {...{ x1, y1, x2, y2 }} className={`g-tick${major ? ' major' : ''}${t >= 100 ? ' red' : ''}`} />
      })}
      {LABELS.map((l) => {
        const [x, y] = point(R_LABEL, l)
        return <text key={l} x={x} y={y} className={`g-label${l > 100 ? ' red' : ''}`}>{l}</text>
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
        className={`g-triangle${!asleep && v.livePower > v.baseline ? ' red' : ''}`}
      />

      {/* Needle */}
      <g transform={`rotate(${angle(v.livePower)} ${CX} ${CY})`} className="g-needle">
        <g ref={tremor}>
          <path d={`M${CX - 2.6} ${CY + 14}L${CX - 1.3} ${CY - 141}h2.6L${CX + 2.6} ${CY + 14}z`} />
        </g>
      </g>
      <circle cx={CX} cy={CY} r="9" className="g-hub" />

      {/* Center, long press opens the debug menu */}
      <g {...press} className="g-center">
        <rect x={CX - 66} y={CY + 22} width="132" height="74" fill="transparent" />
        <text x={CX} y={CY + 66} className="g-power">{Math.round(v.livePower)}</text>
        <text x={CX} y={CY + 89} className={`g-diff${asleep || livePower < baseline ? ' below' : ''}`}>
          {asleep ? 'Asleep' : formatDiff(baselineDiff)}
        </text>
      </g>

      <EffectIcons effects={effects} timers={timers} onOpen={onEffects} />
    </svg>
  )
}
