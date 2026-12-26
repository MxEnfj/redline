import { memo, useEffect, useId, useMemo, useState } from 'react'
import { clock, shortDate } from '../format'
import { CHART, thinned, valuesAt } from '../history'
import Plot, { Flags } from './Plot'
import TimeUse from './TimeUse'

const HEIGHT = 236
const TOP = 30 // room for flags and dates
const BOTTOM = HEIGHT - 20 // room for the time axis
const TICKS = [0, 50, 100, 130]
const MINUTE = 60000

const yFor = (top) => (v) => BOTTOM - (Math.min(top, Math.max(0, v)) / top) * (BOTTOM - TOP)
const y130 = yFor(CHART.top)
const r1 = (v) => Math.round(v * 10) / 10
const pointsPath = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('')
/** Closes a line of px points down to the bottom of the chart. */
const areaPath = (points) => `${pointsPath(points)}L${r1(points.at(-1)[0])} ${BOTTOM}L${r1(points[0][0])} ${BOTTOM}Z`
/** Splits a list where `value` is missing. */
function runs(list, value) {
  const out = []
  let open = null
  for (const item of list) {
    if (value(item) === null) open = null
    else if (open) open.push(item)
    else out.push((open = [item]))
  }
  return out
}
const dayMonth = (at) => shortDate(at).split(' ').slice(1).join(' ')
const whole = (v) => (v == null ? '–' : Math.round(v))
const percent = (v) => (v == null ? '–' : `${Math.round(v)}%`)

/** Title, when, and a legend that doubles as the readout: the newest values, or the ones under the crosshair. */
function Card({ title, when, items, extra, note, children }) {
  return (
    <section className="h-card">
      <header>
        <h2>{title}</h2>
        {extra}
        <span className="h-when">{when}</span>
      </header>
      <ul className="h-legend" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
        {items.map(([key, name, value, red]) => (
          <li key={name}>
            <span><i className={`h-key ${key}`} />{name}</span>
            <b className={red ? 'red' : ''}>{value}</b>
          </li>
        ))}
      </ul>
      <div className="h-body">{children}</div>
      {note && <p className="h-note">{note}</p>}
    </section>
  )
}

function Axis({ ticks, y, side = 'left', unit = '' }) {
  return (
    <svg className="h-axis" width={side === 'left' ? 26 + unit.length * 7 : 20} height={HEIGHT} aria-hidden="true">
      {ticks.map((t) => <text key={t} x={side === 'left' ? 20 + unit.length * 7 : 5} y={y(t)} textAnchor={side === 'left' ? 'end' : 'start'}>{t}{unit}</text>)}
    </svg>
  )
}
const Grid = ({ ticks, y, width }) => ticks.map((t) => <line key={t} className="h-grid" x1="0" x2={width} y1={y(t)} y2={y(t)} />)

/** Everything above the average line, to colour output red there. `line` runs left to right in px. */
const aboveLine = (line, y) => (line.length ? `M${r1(line[0][0])} 0${line.map(([x, v]) => `L${r1(x)} ${r1(y(v))}`).join('')}L${r1(line.at(-1)[0])} 0Z` : 'M0 0')

/** The silver area with its solid edge; whatever the clip lets through is drawn again in red. */
function OutputArea({ shapes, above }) {
  const id = useId()
  return (
    <>
      <clipPath id={id}><path d={above} /></clipPath>
      {shapes.map(([edge, area], i) => (
        <g key={i}>
          <path className="h-out-back" d={area} />
          <path className="h-out" d={area} />
          <path className="h-out-edge" d={edge} />
          <g clipPath={`url(#${id})`}>
            <path className="h-out-back" d={area} />
            <path className="h-over" d={area} />
            <path className="h-over-edge" d={edge} />
          </g>
        </g>
      ))}
    </>
  )
}

/** Chart 1, by the minute. */
const DayDrawing = memo(function DayDrawing({ chart: c, width }) {
  const x = (m) => ((m - c.from) / (c.to - c.from)) * width
  const xy = ([m, v]) => [x(m), y130(v)]
  const shapes = c.steps.map((s) => {
    const line = []
    for (const [m, v] of s.line) {
      if (line.length) line.push([x(m), line.at(-1)[1]])
      line.push([x(m), y130(v)])
    }
    line.push([x(s.to), line.at(-1)[1]])
    return [pointsPath(line), areaPath(line)]
  })
  const avgLine = c.avg.flat().map(([m, v]) => [x(m), v])
  const hours = []
  const h = new Date(c.from * MINUTE)
  h.setHours(Math.ceil((h.getHours() + 1) / 6) * 6, 0, 0, 0)
  for (; h.getTime() <= c.to * MINUTE; h.setHours(h.getHours() + 6)) hours.push(h.getTime() / MINUTE)
  const base = c.baseline.flatMap(([m, v], i) => [[m, v], [c.baseline[i + 1]?.[0] ?? c.to, v]])
  return (
    <>
      {c.avg.map((line) => <path key={line[0][0]} className="h-avg-area" d={areaPath(line.map(xy))} />)}
      {c.sleeps.map((z) => <rect key={z.s} className="h-sleep" x={x(z.s)} y={TOP} width={Math.max(1, x(z.e) - x(z.s))} height={BOTTOM - TOP} />)}
      <Grid ticks={TICKS} y={y130} width={width} />
      <OutputArea shapes={shapes} above={aboveLine(avgLine, y130)} />
      {c.wakes.map((m) => {
        const left = width - x(m) < 74
        return (
          <g key={m} className="h-wake">
            <line x1={x(m)} x2={x(m)} y1={TOP - 11} y2={BOTTOM} />
            <text x={x(m) + (left ? -5 : 5)} y={TOP - 7} textAnchor={left ? 'end' : 'start'}>{shortDate(m * MINUTE)}</text>
          </g>
        )
      })}
      <path className="h-base" d={pointsPath(base.map(xy))} />
      {c.avg.map((line) => <path key={line[0][0]} className="h-avg" d={pointsPath(line.map(xy))} />)}
      {c.power.map((line) => <path key={line[0][0]} className="h-live" d={pointsPath(line.map(xy))} />)}
      {hours.map((m) => {
        const at = x(m)
        return at > 16 && at < width - 16 && <text key={m} className="h-tick" x={at} y={HEIGHT - 6}>{clock(m)}</text>
      })}
      <Flags flags={c.flags.map((f) => ({ x: x(f.at), title: f.title }))} width={width} bottom={BOTTOM} />
    </>
  )
})

/** The crosshair: a line, and a dot on each value. */
const Cross = ({ x, dots }) => (
  <g className="h-cross">
    <line x1={x} x2={x} y1={TOP - 12} y2={BOTTOM} />
    {dots.filter(([v]) => v !== null).map(([v, key, y = y130]) => <circle key={key} className={key} cx={x} cy={y(v)} r="3.5" />)}
  </g>
)

function DayChart({ chart, jump }) {
  const [probe, setProbe] = useState(null)
  const span = chart.to - chart.from
  const at = probe === null ? chart.to : Math.min(chart.to, Math.max(chart.from, probe))
  const v = valuesAt(chart, at)
  const target = useMemo(() => {
    if (!jump) return null
    const m = Math.min(chart.to, Math.max(chart.from, jump.m))
    return { m, x: (width) => ((m - chart.from) / span) * width }
  }, [jump])
  useEffect(() => {
    if (target) setProbe(target.m)
  }, [target])
  return (
    <Card
      title="Last 24h"
      when={probe === null ? 'Now' : `${shortDate(at * MINUTE)} · ${clock(at)}`}
      items={[
        ['live', 'Live Power', v.power === null && chart.sleeps.some((z) => z.s <= at && at <= z.e) ? 'Asleep' : whole(v.power)], ['avg', 'Avg Power', whole(v.avg)], ['base', 'Baseline', whole(v.baseline)],
        ['out', 'Output', percent(v.output), isOver(v.output, v.avg)],
      ]}
    >
      <Axis ticks={TICKS} y={y130} />
      <Plot
        label="Power, its running average, the baseline and output, minute by minute" height={HEIGHT} jump={target}
        content={(view) => (span / CHART.windowMins) * view}
        onProbe={(px, width) => setProbe(px === null ? null : Math.round(chart.from + (px / width) * span))}
      >
        {({ width }) => (
          <>
            <DayDrawing chart={chart} width={width} />
            {probe !== null && (
              <Cross x={((at - chart.from) / span) * width} dots={[[v.output, 'out'], [v.baseline, 'base'], [v.avg, 'avg'], [v.power, 'live']]} />
            )}
          </>
        )}
      </Plot>
    </Card>
  )
}

const isOver = (score, avg) => score !== null && avg !== null && Math.round(score) > Math.round(avg)
/** Up to 60 days share the width; past that each keeps a sixtieth of it and the chart scrolls. */
const dailyWidth = (count) => (view) => Math.max(view, (count / CHART.fitDays) * view)
const useDayProbe = (rows) => {
  const [probe, setProbe] = useState(null)
  const i = probe === null ? rows.length - 1 : Math.min(rows.length - 1, probe)
  return { i, row: rows[i], held: probe !== null, onProbe: (px, width) => setProbe(px === null ? null : Math.min(rows.length - 1, Math.floor((px / width) * rows.length))) }
}
const whenDay = (row, held, i, rows) => (held && i < rows.length - 1 ? shortDate(row.start) : 'Today so far')

function DayLabels({ rows, slot, width }) {
  return thinned(rows.length, slot, 62).map((i) => {
    const x = (i + 0.5) * slot
    // The outermost labels lean inwards instead of being cut.
    const [at, anchor] = x < 24 ? [1, 'start'] : x > width - 24 ? [width - 1, 'end'] : [x, 'middle']
    return <text key={i} className="h-tick" x={at} y={HEIGHT - 6} style={{ textAnchor: anchor }}>{dayMonth(rows[i].start)}</text>
  })
}
const flagsOf = (rows, slot) => rows.flatMap((r, i) => (r.flag ? [{ x: i * slot, title: r.flag }] : []))

/** Chart 2, one point a day. */
const PowerDrawing = memo(function PowerDrawing({ rows, width }) {
  const slot = width / rows.length
  const x = (i) => (i + 0.5) * slot
  const indexed = rows.map((r, i) => ({ ...r, i }))
  // A day with no neighbours still gets a short piece of line.
  const line = (run, key) => (run.length > 1 ? run.map((r) => [x(r.i), r[key]]) : [[x(run[0].i) - 5, run[0][key]], [x(run[0].i) + 5, run[0][key]]])
  const toPx = (points) => points.map(([px, v]) => [px, y130(v)])
  const toPath = (points) => pointsPath(toPx(points))
  const paths = (key) => runs(indexed, (r) => r[key]).map((run) => toPath(line(run, key)))
  const shapes = runs(indexed, (r) => r.score).map((run) => {
    const points = toPx(line(run, 'score'))
    return [pointsPath(points), areaPath(points)]
  })
  const averages = indexed.filter((r) => r.avg !== null)
  const above = averages.length ? aboveLine(line(averages, 'avg'), y130) : 'M0 0'
  return (
    <>
      {runs(indexed, (r) => r.avg).map((run, i) => <path key={i} className="h-avg-area" d={areaPath(toPx(line(run, 'avg')))} />)}
      <Grid ticks={TICKS} y={y130} width={width} />
      <g className="h-quiet"><OutputArea shapes={shapes} above={above} /></g>
      {paths('avg').map((d, i) => <path key={i} className="h-avg" d={d} />)}
      {paths('baseline').map((d, i) => (
        <g key={i}>
          <path className="h-base-back" d={d} />
          <path className="h-base main" d={d} />
        </g>
      ))}
      <DayLabels rows={rows} slot={slot} width={width} />
      <Flags flags={flagsOf(rows, slot)} width={width} bottom={BOTTOM} />
    </>
  )
})

function PowerChart({ rows }) {
  const { i, row, held, onProbe } = useDayProbe(rows)
  return (
    <Card
      title="Power, all time"
      when={whenDay(row, held, i, rows)}
      items={[
        ['base', 'Baseline', whole(row.baseline)], ['avg', 'Avg Power', whole(row.avg)],
        ['out', 'Action Score', row.rest ? 'Rest' : percent(row.score), isOver(row.score, row.avg)],
      ]}
    >
      <Axis ticks={TICKS} y={y130} />
      <Plot label="Baseline, average Power and Action Score, day by day" height={HEIGHT} content={dailyWidth(rows.length)} onProbe={onProbe}>
        {({ width }) => (
          <>
            <PowerDrawing rows={rows} width={width} />
            {held && <Cross x={(i + 0.5) * (width / rows.length)} dots={[[row.score, 'out'], [row.avg, 'avg'], [row.baseline, 'base']]} />}
          </>
        )}
      </Plot>
    </Card>
  )
}

const SIZES = { actions: 'Actions', stacks: 'Avg stacks' }

/** Chart 3, one bar a day. */
const OutputDrawing = memo(function OutputDrawing({ rows, width, size, y, ySize, ticks }) {
  const slot = width / rows.length
  const bar = Math.min(26, Math.max(1.5, slot * 0.74))
  // Rest days have their own tick, so the line skips them instead of dropping to 0.
  const steps = runs(rows.map((r, i) => ({ v: r.rest ? null : r[size], i })), (r) => r.v)
    .map((run) => pointsPath(run.flatMap((r) => [[r.i * slot, ySize(r.v)], [(r.i + 1) * slot, ySize(r.v)]])))
  return (
    <>
      <Grid ticks={ticks} y={y} width={width} />
      {rows.map((r, i) => {
        const x = (i + 0.5) * slot - bar / 2
        if (r.rest) {
          return (
            <g key={i} className="h-rest">
              <line x1={x} x2={x + bar} y1={BOTTOM - 1} y2={BOTTOM - 1} />
              {slot >= 21 && <text x={x + bar / 2} y={BOTTOM - 6}>rest</text>}
            </g>
          )
        }
        if (!r.score) return null
        const split = isOver(r.score, r.avg) ? r.avg : r.score
        return (
          <g key={i}>
            <rect className="h-bar" x={x} width={bar} y={y(split)} height={BOTTOM - y(split)} />
            {split < r.score && <rect className="h-bar over" x={x} width={bar} y={y(r.score)} height={y(split) - y(r.score)} />}
          </g>
        )
      })}
      {steps.map((d, i) => (
        <g key={i}>
          <path className="h-size-back" d={d} />
          <path className="h-size" d={d} />
        </g>
      ))}
      <line className="h-ref" x1="0" x2={width} y1={y(100)} y2={y(100)} />
      <DayLabels rows={rows} slot={slot} width={width} />
      <Flags flags={flagsOf(rows, slot)} width={width} bottom={BOTTOM} />
    </>
  )
})

function OutputChart({ rows }) {
  const [size, setSize] = useState('actions')
  const { i, row, held, onProbe } = useDayProbe(rows)
  const scale = useMemo(() => {
    const top = Math.max(CHART.top, Math.ceil(Math.max(...rows.map((r) => r.score ?? 0)) / 10) * 10)
    const gap = top > 300 ? 100 : 50
    const ticks = top === CHART.top ? TICKS : Array.from({ length: Math.floor(top / gap) + 1 }, (_, k) => k * gap)
    // The biggest plan sits just under the top, clear of the 100% line.
    const most = Math.max(1, ...rows.map((r) => r[size] ?? 0))
    return { y: yFor(top), ticks, ySize: yFor(most / 0.9), sizeTicks: [0, ...(most % 2 ? [] : [most / 2]), most] }
  }, [rows, size])
  return (
    <Card
      title="Output history"
      when={whenDay(row, held, i, rows)}
      extra={
        <select className="h-select" value={size} aria-label="Plan size shown as" onChange={(e) => setSize(e.target.value)}>
          {Object.entries(SIZES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      }
      items={[
        ['bar', 'Action Score', row.rest ? 'Rest' : percent(row.score), isOver(row.score, row.avg)],
        ['avg', 'Avg Power', whole(row.avg)], ['size', SIZES[size], row[size] ?? '–'],
      ]}
      note="Steady % while plan size grows means your capacity is rising."
    >
      <Axis ticks={scale.ticks} y={scale.y} unit="%" />
      <Plot label="Action Score and plan size, day by day" height={HEIGHT} content={dailyWidth(rows.length)} onProbe={onProbe}>
        {({ width }) => (
          <>
            <OutputDrawing rows={rows} width={width} size={size} {...scale} />
            {held && <Cross x={(i + 0.5) * (width / rows.length)} dots={[[row.score, 'bar', scale.y], [row[size], 'size', scale.ySize]]} />}
          </>
        )}
      </Plot>
      <Axis ticks={scale.sizeTicks} y={scale.ySize} side="right" />
    </Card>
  )
}

/** `history` comes from buildHistory, or null when nothing is logged; `use` from timeUse. `jump` ({ m }) moves chart 1 (debug). */
export default function HistoryScreen({ history, use, now, jump }) {
  if (!history?.daily.length) return <p className="h-empty">Log for a day to see your history.</p>
  return (
    <div className="h-charts">
      <DayChart chart={history.intraday} jump={jump} />
      <PowerChart rows={history.daily} />
      <OutputChart rows={history.daily} />
      {use && <TimeUse use={use} now={now} />}
    </div>
  )
}
