import { useState } from 'react'
import { time } from '../format'
import { conditionSummary, stepCount } from '../protocols'
import { ProtocolIcon } from './Icons'
import Sheet from './Sheet'

const ENDS = { any: 'Ends when any of these holds:', all: 'Ends when all of these hold:', specific: 'Ends when this holds:' }

function AboutSheet({ protocol, ctx, onClose }) {
  const { exit } = protocol
  const list = exit.logic === 'specific' ? exit.conditions.filter((c) => c.id === exit.specific) : exit.conditions
  return (
    <Sheet title={protocol.title} onClose={onClose}>
      <div className="p-about">
        <p className={protocol.description ? '' : 'muted'}>{protocol.description || 'No description.'}</p>
        <h3>{ENDS[exit.logic]}</h3>
        <ul>{list.map((c) => <li key={c.id}>{conditionSummary(c, ctx)}</li>)}</ul>
        <p className="muted small">Snooze pauses it. Switching it off in the Protocols tab is the only full stop.</p>
      </div>
    </Sheet>
  )
}

/** "Triggered by: Power below 30 · Sleep debt · 08:42" or "Started manually · 08:42". */
function trigger(instance) {
  const when = time(instance.activatedAt)
  if (instance.how === 'trigger') return { label: 'Triggered by', text: `${instance.fired.join(' · ')} · ${when}` }
  return { label: instance.how === 'forced' ? 'Forced from debug' : 'Started manually', text: `· ${when}` }
}

function ProtocolCard({ view, ctx, chip, onChip, onSnooze }) {
  const [open, setOpen] = useState(false)
  const [about, setAbout] = useState(false)
  const { protocol: p, instance, steps } = view
  const { next, label } = stepCount(steps)
  const why = trigger(instance)
  return (
    <div className={`p-card${open ? ' open' : ''}`}>
      <div className="p-card-head">
        <button type="button" className="p-card-main" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ProtocolIcon size={20} />
          <span className="p-card-count">[{label}]</span>
          <span className="p-card-line">
            <b>{p.title}:</b> {next < 0 ? 'all steps done ✓' : steps[next].label}
          </span>
          <span className="chevron" aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
        {chip && <button type="button" className="p-chip" aria-label={chip.label} onClick={onChip}>{chip.text}</button>}
      </div>
      {open && (
        <div className="p-drop">
          <p className="p-why"><span className="muted">{why.label}</span> {why.text}</p>
          <ol className="p-steps">
            {steps.map((s, i) => (
              <li key={s.step.id} className={s.done ? 'done' : i === next ? 'next' : ''}>
                <span className="p-check" aria-label={s.done ? 'Done' : i === next ? 'Next' : undefined}>{s.done ? '✓' : i + 1}</span>
                <span className="p-step-text">{s.label}</span>
                {!s.done && s.have > 0 && <span className="p-part">{s.have}/{s.need}{s.r.type === 'timed' ? ' min' : ''}</span>}
              </li>
            ))}
          </ol>
          <div className="p-drop-actions">
            <button type="button" className="round-btn" aria-label={`About ${p.title}`} onClick={() => setAbout(true)}>?</button>
            <button type="button" className="btn small" onClick={() => onSnooze(instance, 1, p.title)}>Snooze 1h</button>
            <button type="button" className="btn small" onClick={() => onSnooze(instance, 24, p.title)}>Snooze 1d</button>
          </div>
        </div>
      )}
      {about && <AboutSheet protocol={p} ctx={ctx} onClose={() => setAbout(false)} />}
    </div>
  )
}

/**
 * The homescreen card, in the status box's slot. The most recently activated protocol shows; a "+N" chip
 * expands the rest as a stack, each with its own dropdown. `views` come from activeViews.
 */
export default function ProtocolCards({ views, ctx, onSnooze }) {
  const [expanded, setExpanded] = useState(false)
  const more = views.length - 1
  const shown = expanded && more > 0 ? views : views.slice(0, 1)
  return (
    <div className="p-cards">
      {shown.map((v, i) => (
        <ProtocolCard
          key={v.instance.id}
          view={v}
          ctx={ctx}
          onSnooze={onSnooze}
          chip={i === 0 && more > 0 ? (expanded ? { text: '−', label: 'Show only the latest' } : { text: `+${more}`, label: `Show ${more} more active` }) : null}
          onChip={() => setExpanded(!expanded)}
        />
      ))}
    </div>
  )
}
