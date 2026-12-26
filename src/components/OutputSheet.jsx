import { useRef, useState } from 'react'
import { createPlan, deleteOutputAction, deletePlan, saveOutputAction, saveWeights, updatePlan } from '../db'
import { gainPct, span } from '../format'
import { useLongPress } from '../hooks'
import { linkWeights, shares, wholeShares } from '../output'
import { Segmented, Stepper } from './Fields'
import { TrashIcon } from './Icons'
import OutputForm from './OutputForm'
import Sheet from './Sheet'

const MODES = [['equal', 'Equal'], ['average', 'By average'], ['custom', 'Custom']]
const MODE_HINTS = {
  equal: 'Every action gets the same share.',
  average: 'An action with more average stacks gets a bigger share.',
  custom: 'Move one and the others make room. They always add up to 100%.',
}

function OutputRow({ row, running, onTap, onEdit }) {
  const { action: a, done, mins, min, avg, max, perStack } = row
  const short = min > 0 && done < min
  const press = useLongPress(onEdit, { onTap })
  return (
    <button type="button" className="output-row" {...press}>
      <span className="row-emoji">{a.emoji}</span>
      <span className="output-main">
        <span className="output-top">
          <span className="row-name">{a.name}</span>
          <span className="output-rate">{gainPct(perStack)}/stack</span>
        </span>
        <span className="output-bar" aria-hidden="true">
          <i style={{ width: `${(Math.min(done, max) / max) * 100}%` }} />
          {min > 0 && min < avg && <u className={short ? 'short' : ''} style={{ left: `${(min / max) * 100}%` }} />}
          <b style={{ left: `${(avg / max) * 100}%` }} />
        </span>
        <span className="output-progress muted">
          {done}/{avg}{a.type === 'timed' && ` · ${mins ? span(mins) : '0m'}`} · {short && <strong>min {min}</strong>}{short && ' · '}max {max}
          {running && <em>running · tap to end</em>}
        </span>
      </span>
    </button>
  )
}

function OffRow({ action, onEdit }) {
  const press = useLongPress(onEdit)
  return (
    <button type="button" className="output-row off" aria-disabled="true" {...press}>
      <span className="row-emoji">{action.emoji}</span>
      <span className="row-name">{action.name}</span>
    </button>
  )
}

function Quantity({ action, onAdd }) {
  const [quantity, setQuantity] = useState(1)
  const n = Number(quantity)
  const ok = Number.isInteger(n) && n >= 1
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (ok) onAdd(n) }}>
      {action.description && <p className="muted">{action.description}</p>}
      <Stepper label="How many" value={quantity} min={1} onChange={setQuantity} />
      <button type="submit" className="btn primary" disabled={!ok}>Add</button>
    </form>
  )
}

function Weights({ plan, onDone }) {
  const [mode, setMode] = useState(plan.weightMode)
  const [custom, setCustom] = useState(() => shares(plan.actions, 'custom'))
  // Proportions come from where the drag began, so pushing one to 100 and back restores the others.
  const drag = useRef(null)
  const move = (i, value) => {
    if (drag.current?.i !== i) drag.current = { i, from: custom }
    setCustom(linkWeights(drag.current.from, i, value))
  }
  const weights = mode === 'custom' ? custom : shares(plan.actions, mode)
  const whole = wholeShares(weights)
  return (
    <div className="form">
      <Segmented name="weights" options={MODES} value={mode} onChange={setMode} />
      <p className="muted small">{MODE_HINTS[mode]}</p>
      <ul className="weights">
        {plan.actions.map((a, i) => (
          <li key={a.id}>
            <span className="row-emoji">{a.emoji}</span>
            <span className="weights-main">
              <span className="row-name">{a.name}</span>
              {mode === 'custom' && (
                <input type="range" min="0" max="100" value={whole[i]} disabled={plan.actions.length === 1} aria-label={`Weight of ${a.name}`} onChange={(e) => move(i, Number(e.target.value))} />
              )}
            </span>
            <output>{whole[i]}%</output>
          </li>
        ))}
      </ul>
      <p className="muted small">On days when some actions are off, the rest are scaled up to 100%.</p>
      <button type="button" className="btn primary" onClick={async () => { await saveWeights(plan.id, mode, Object.fromEntries(plan.actions.map((a, i) => [a.id, custom[i]]))); onDone() }}>Save</button>
    </div>
  )
}

function PlanFields({ plan, label, onSave }) {
  const [title, setTitle] = useState(plan?.title ?? '')
  const [description, setDescription] = useState(plan?.description ?? '')
  const changed = title.trim() !== (plan?.title ?? '') || description.trim() !== (plan?.description ?? '')
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (title.trim() && changed) onSave({ title: title.trim(), description: description.trim() }) }}>
      <label className="field">
        <span>Title</span>
        <input value={title} maxLength={40} autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        <span>Description (optional)</span>
        <textarea rows="2" value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      {(changed || !plan) && <button type="submit" className="btn primary" disabled={!title.trim()}>{label}</button>}
    </form>
  )
}

/** The plan name, opening a list of every plan. */
function PlanMenu({ current, next, plans, onPick, onNew, onEdit }) {
  const [open, setOpen] = useState(false)
  const act = (fn) => () => { setOpen(false); fn() }
  return (
    <div className="plan-menu">
      <button type="button" className="plan-current" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span><span className="muted small">Goal plan</span><b>{current?.title ?? 'None'}</b></span>
        <span className="chevron" aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <ul>
          {plans.map((p) => (
            <li key={p.id}>
              <button type="button" aria-current={p.id === current?.id} onClick={act(() => onPick(p))}>
                {p.title}{p.id === current?.id && <span className="muted">active</span>}{p.id === next?.id && <span className="muted">starts next</span>}
              </button>
            </li>
          ))}
          <li><button type="button" onClick={act(onNew)}>+ New plan</button></li>
          <li><button type="button" onClick={act(onEdit)}>Edit plans</button></li>
        </ul>
      )}
      {next && !open && <p className="muted small plan-next">{next.title} starts next output day. Pick {current?.deletedAt ? 'another plan' : current?.title} to cancel.</p>}
    </div>
  )
}

/**
 * The "Log output" screen and everything behind it: quantities, the action editor, weights and plans.
 * `output` comes from runOutput. `onSwitch` takes switchPlan's options.
 */
export default function OutputSheet({ output, runningIds, onLog, onSwitch, onClose }) {
  const [view, setView] = useState({ name: 'list' })
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { today, plans, next } = output
  const go = (v) => {
    setConfirmDelete(false)
    setView(v)
  }
  const toList = () => go({ name: 'list' })
  const planOf = (id) => plans.find((p) => p.id === id) ?? (today.plan?.id === id ? today.plan : null)
  const trash = (label) => (
    <button type="button" className="round-btn" aria-label={label} onClick={() => setConfirmDelete(true)}><TrashIcon /></button>
  )

  const start = (plan, mode, reset = false) =>
    onSwitch({ planId: plan.id, title: plan.title, mode, after: today.start, voidIds: reset ? today.entries.map((e) => e.id) : [] })
  const pick = (plan) => {
    if (plan.id === today.plan?.id) {
      if (next) start(plan, 'now') // cancels the change waiting for tomorrow
      return toList()
    }
    if (today.entries.length) return go({ name: 'switch', plan })
    start(plan, 'now')
    toList()
  }

  if (view.name === 'quantity') {
    return (
      <Sheet key="output" title={`${view.action.emoji} ${view.action.name}`} onClose={onClose}>
        <Quantity action={view.action} onAdd={(n) => onLog(view.action, n)} />
      </Sheet>
    )
  }

  if (view.name === 'switch') {
    const { plan } = view
    return (
      <Sheet key="output" title={`Switch to ${plan.title}?`} onClose={onClose}>
        <p className="muted">You already logged output today under {today.plan?.title}.</p>
        <div className="choices">
          <button type="button" className="btn" onClick={() => { start(plan, 'next'); toList() }}>
            Freeze today, start tomorrow
            <span className="muted">Today keeps {today.plan?.title} and its score.</span>
          </button>
          <button type="button" className="btn" onClick={() => { start(plan, 'now', true); toList() }}>
            Reset today, start now
            <span className="muted">Today's entries stay in the log but stop counting. The score restarts at 0.</span>
          </button>
          <button type="button" className="btn plain" onClick={toList}>Cancel</button>
        </div>
      </Sheet>
    )
  }

  if (view.name === 'form') {
    const plan = planOf(view.planId)
    const { action, back } = view
    return (
      <Sheet key="output" title={action ? 'Edit output action' : 'New output action'} onClose={onClose} extra={action && trash(`Delete ${action.name}`)}>
        <OutputForm
          plan={plan}
          action={action}
          confirmDelete={confirmDelete}
          onKeep={() => setConfirmDelete(false)}
          onSave={async (fields) => { await saveOutputAction(plan.id, fields); go(back) }}
          onDelete={async () => { await deleteOutputAction(plan.id, action.id); go(back) }}
        />
      </Sheet>
    )
  }

  if (view.name === 'weights') {
    return (
      <Sheet key="output" title="Weights" onClose={onClose}>
        <Weights plan={planOf(view.planId)} onDone={() => go(view.back)} />
      </Sheet>
    )
  }

  if (view.name === 'new-plan') {
    return (
      <Sheet key="output" title="New plan" onClose={onClose}>
        <PlanFields label="Create" onSave={async (values) => go({ name: 'plan', planId: await createPlan(values) })} />
      </Sheet>
    )
  }

  if (view.name === 'plans') {
    return (
      <Sheet key="output" title="Edit plans" onClose={onClose}>
        <ul className="plan-list">
          {plans.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => go({ name: 'plan', planId: p.id })}>
                <span><b>{p.title}</b><span className="muted small">{p.actions.length} output action{p.actions.length === 1 ? '' : 's'}{p.id === today.plan?.id ? ' · active' : ''}</span></span>
                <span className="chevron" aria-hidden="true">›</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn wide" onClick={toList}>Back to the list</button>
      </Sheet>
    )
  }

  if (view.name === 'plan') {
    const plan = planOf(view.planId)
    if (!plan) return <Sheet key="output" title="Plan" onClose={onClose} /> // for the moment before it's saved
    const active = plan.id === today.plan?.id
    const others = plans.filter((p) => p.id !== plan.id)
    // Who takes over when this plan is in use, today or from tomorrow.
    const heir = active ? (next && next.id !== plan.id ? null : others[0]) : next?.id === plan.id ? (today.plan.deletedAt ? others[0] : today.plan) : null
    const heirMode = active && today.entries.length ? 'next' : heir && heir.id !== today.plan?.id && today.entries.length ? 'next' : 'now'
    return (
      <Sheet key="output" title={plan.title} onClose={onClose} extra={others.length > 0 && trash(`Delete ${plan.title}`)}>
        <div className="form">
          {confirmDelete && (
            <div className="confirm" role="alert">
              <p>
                Delete {plan.title}? Its entries stay in your log and past days keep their scores.
                {heir && active && (heirMode === 'next' ? ` Today keeps its score, and ${heir.title} takes over next output day.` : ` ${heir.title} takes over now.`)}
              </p>
              <div className="buttons">
                <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>Keep</button>
                <button
                  type="button" className="btn primary"
                  onClick={async () => {
                    await deletePlan(plan.id, heir && { planId: heir.id, title: heir.title, mode: heirMode, after: today.start })
                    go({ name: 'plans' })
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          )}
          <PlanFields key={`${plan.id}|${plan.title}|${plan.description}`} plan={plan} label="Save" onSave={(values) => updatePlan(plan.id, values)} />
          <div className="field">
            <span>Output actions</span>
            <ul className="plan-list">
              {plan.actions.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => go({ name: 'form', planId: plan.id, action: a, back: view })}>
                    <span className="row-emoji">{a.emoji}</span>
                    <span><b>{a.name}</b><span className="muted small">{a.min} / {a.avg} / {a.max}{a.type === 'timed' ? ` · ${a.stackMins} min` : ''}</span></span>
                    <span className="chevron" aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
              <li><button type="button" onClick={() => go({ name: 'form', planId: plan.id, back: view })}>+ Add output action</button></li>
            </ul>
          </div>
          {plan.actions.length > 1 && (
            <button type="button" className="btn" onClick={() => go({ name: 'weights', planId: plan.id, back: view })}>Weights: {MODES.find(([id]) => id === plan.weightMode)[1]}</button>
          )}
          {!active && <button type="button" className="btn primary" onClick={() => pick(plan)}>Use this plan</button>}
          <button type="button" className="btn" onClick={toList}>Back to the list</button>
        </div>
      </Sheet>
    )
  }

  const { plan, rows, off } = today
  const list = { name: 'list' }
  return (
    <Sheet key="output" title="Log output" onClose={onClose}>
      <PlanMenu current={plan} next={next} plans={plans} onPick={pick} onNew={() => go({ name: 'new-plan' })} onEdit={() => go({ name: 'plans' })} />
      {plan?.description && <p className="muted small plan-about">{plan.description}</p>}
      <ul className="output-list">
        {rows.map((row) => (
          <li key={row.action.id}>
            <OutputRow
              row={row}
              running={runningIds.has(row.action.id)}
              onTap={() => (row.action.type === 'counted' ? go({ name: 'quantity', action: row.action }) : onLog(row.action))}
              onEdit={() => go({ name: 'form', planId: plan.id, action: row.action, back: list })}
            />
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className="empty">{plan?.actions.length ? 'Nothing scheduled today. Rest day.' : 'No output actions yet.'}</p>}
      <button type="button" className="btn wide dashed" onClick={() => go({ name: 'form', planId: plan.id, back: list })}>+ Add output action</button>
      {plan?.actions.length > 1 && (
        <button type="button" className="btn wide" onClick={() => go({ name: 'weights', planId: plan.id, back: list })}>Weights: {MODES.find(([id]) => id === plan.weightMode)[1]}</button>
      )}
      {off.length > 0 && (
        <section className="output-off">
          <h3>Not scheduled today</h3>
          {off.map((a) => <OffRow key={a.id} action={a} onEdit={() => go({ name: 'form', planId: plan.id, action: a, back: list })} />)}
        </section>
      )}
      {plan?.actions.length > 0 && <p className="muted small output-hint">Long press an action to edit it.</p>}
    </Sheet>
  )
}
