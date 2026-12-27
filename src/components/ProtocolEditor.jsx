import { useRef, useState } from 'react'
import { createProtocol, deleteProtocol, saveProtocol } from '../db'
import { CLEAR_OPTIONS } from '../engine'
import { sizesFor } from '../format'
import {
  CONDITION_TYPES, EXIT_TYPES, LOGIC, TRIGGER_TYPES, blankCondition, newConditionId, protocolError, resolveStep, stepLabel,
} from '../protocols'
import DeleteButton from './DeleteButton'
import { Segmented, Stepper } from './Fields'
import Sheet from './Sheet'

const LOGIC_HINTS = {
  any: 'One condition holding is enough.',
  all: 'Every condition must hold.',
  specific: 'Only the condition you mark decides.',
}

export const blankProtocol = () => ({
  title: '',
  description: '',
  on: true,
  trigger: { logic: 'all', specific: null, conditions: [blankCondition('livePower')] },
  exit: { logic: 'any', specific: null, conditions: [blankCondition('livePower', { op: 'above', value: 50 }), blankCondition('allSteps')] },
  steps: [],
})

const toMinutes = (v) => {
  const [h, m] = v.split(':').map(Number)
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
}
const toClock = (m) => (Number.isInteger(m) ? `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` : '')

/** Number fields hold what was typed; this turns them back into numbers for saving. */
const numbers = (group) => ({
  ...group,
  conditions: group.conditions.map((c) => ('value' in c && typeof c.value === 'string' ? { ...c, value: Number(c.value) } : c)),
})

/** The actions a condition can point to: power actions, then each plan's output actions. */
function ActionSelect({ value, timedOnly, countOnly, actions, plans, onChange }) {
  const fits = (a) => (timedOnly ? a.type === 'timed' : countOnly ? a.type !== 'timed' : true)
  const all = [...actions, ...plans.flatMap((p) => p.actions)]
  return (
    <select aria-label="Action" value={value ?? ''} onChange={(e) => onChange(all.find((a) => a.id === e.target.value))}>
      <option value="" disabled>Pick an action</option>
      <optgroup label="Power">
        {actions.filter(fits).map((a) => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}
      </optgroup>
      {plans.map((p) => (
        <optgroup key={p.id} label={`🎯 ${p.title}`}>
          {p.actions.filter(fits).map((a) => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

function NumberInput({ label, value, unit, step = 1, onChange }) {
  return (
    <span className="num-input p-num">
      <input type="number" inputMode="decimal" min="0" step={step} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} />
      {unit && <i>{unit}</i>}
    </span>
  )
}

function OpSelect({ ops, value, onChange }) {
  return (
    <select aria-label="Comparison" value={value} onChange={(e) => onChange(e.target.value)}>
      {ops.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  )
}

function ConditionFields({ c, set, actions, plans, effects }) {
  const t = CONDITION_TYPES[c.type]
  switch (t.fields) {
    case 'compare':
      return (
        <div className="p-inline">
          <OpSelect ops={t.ops} value={c.op} onChange={(op) => set({ op })} />
          <NumberInput label={t.label} value={c.value} unit={t.unit} onChange={(value) => set({ value })} />
        </div>
      )
    case 'gap':
      return (
        <div className="p-inline">
          <span>Power</span>
          <NumberInput label="Points" value={c.value} unit="+" onChange={(value) => set({ value })} />
          <OpSelect ops={t.ops} value={c.op} onChange={(op) => set({ op })} />
          <span>baseline</span>
        </div>
      )
    case 'flag':
      return <Segmented name={`flag-${c.id}`} options={[[true, 'On'], [false, 'Off']]} value={c.value} onChange={(value) => set({ value })} />
    case 'effect':
      return (
        <div className="p-stack">
          <select aria-label="Status effect" value={c.effect} onChange={(e) => set({ effect: e.target.value, effectName: effects.find(([id]) => id === e.target.value)?.[1] })}>
            {effects.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            {!effects.some(([id]) => id === c.effect) && <option value={c.effect}>{c.effectName ?? 'Effect'} (deleted)</option>}
          </select>
          <Segmented name={`effect-${c.id}`} options={[[true, 'Present'], [false, 'Absent']]} value={c.value} onChange={(value) => set({ value })} />
        </div>
      )
    case 'action':
      return (
        <div className="p-stack">
          <ActionSelect
            value={c.actionId} timedOnly={t.timedOnly} countOnly={c.type === 'actionCount'} actions={actions} plans={plans}
            onChange={(a) => set({ actionId: a.id, actionName: a.name })}
          />
          <div className="p-inline">
            <OpSelect ops={t.ops} value={c.op} onChange={(op) => set({ op })} />
            <NumberInput label="Amount" value={c.value} unit={t.unit} onChange={(value) => set({ value })} />
          </div>
        </div>
      )
    case 'time':
      return (
        <div className="p-inline">
          <span>Between</span>
          <input type="time" aria-label="From" value={toClock(c.from)} onChange={(e) => set({ from: toMinutes(e.target.value) })} />
          <span>and</span>
          <input type="time" aria-label="To" value={toClock(c.to)} onChange={(e) => set({ to: toMinutes(e.target.value) })} />
        </div>
      )
    case 'hours':
      return (
        <div className="p-inline">
          <NumberInput label="Hours" value={c.value} unit="h" step={0.5} onChange={(value) => set({ value })} />
          <span>after activation</span>
        </div>
      )
    default:
      return <p className="muted small">When every step is checked.</p>
  }
}

function GroupEditor({ name, group, types, actions, plans, effects, onChange }) {
  const set = (changes) => onChange({ ...group, ...changes })
  const setLogic = (logic) => set({ logic, specific: logic === 'specific' && !group.conditions.some((c) => c.id === group.specific) ? group.conditions[0]?.id ?? null : group.specific })
  const replace = (i, c) => set({ conditions: group.conditions.map((x, j) => (j === i ? c : x)) })
  return (
    <section className="p-group">
      <h2>{name === 'trigger' ? 'Trigger' : 'Exit'}</h2>
      <Segmented name={`${name}-logic`} options={LOGIC} value={group.logic} onChange={setLogic} />
      <p className="muted small">{LOGIC_HINTS[group.logic]}{name === 'trigger' && ' "Start now" works on top of these.'}</p>
      <ul className="p-conds">
        {group.conditions.map((c, i) => (
          <li key={c.id} className={`p-cond${group.logic === 'specific' && group.specific === c.id ? ' marked' : ''}`}>
            <div className="p-cond-top">
              {group.logic === 'specific' && (
                <label className="p-mark">
                  <input type="radio" name={`${name}-specific`} checked={group.specific === c.id} onChange={() => set({ specific: c.id })} />
                  <span>Decides</span>
                </label>
              )}
              <select aria-label="Condition type" value={c.type} onChange={(e) => replace(i, blankCondition(e.target.value, { id: c.id }))}>
                {types.map((k) => <option key={k} value={k}>{CONDITION_TYPES[k].label}</option>)}
              </select>
              <button type="button" className="p-remove" aria-label="Remove condition" onClick={() => set({ conditions: group.conditions.filter((x) => x !== c) })}>×</button>
            </div>
            <ConditionFields c={c} set={(changes) => replace(i, { ...c, ...changes })} actions={actions} plans={plans} effects={effects} />
          </li>
        ))}
      </ul>
      <button type="button" className="btn small p-add" onClick={() => set({ conditions: [...group.conditions, blankCondition(types[0])] })}>+ Add condition</button>
    </section>
  )
}

/** Steps in order. Drag the handle to move one. */
function StepList({ steps, ctx, onMove, onEdit }) {
  const [drag, setDrag] = useState(null) // { from, to, dy, h }
  const start = useRef(0)
  const handle = (i) => ({
    onPointerDown: (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      start.current = e.clientY
      setDrag({ from: i, to: i, dy: 0, h: e.currentTarget.closest('li').offsetHeight + 6 }) // + the gap between rows
    },
    onPointerMove: (e) => {
      if (!drag) return
      const dy = e.clientY - start.current
      setDrag({ ...drag, dy, to: Math.min(steps.length - 1, Math.max(0, drag.from + Math.round(dy / drag.h))) })
    },
    onPointerUp: () => {
      if (drag && drag.to !== drag.from) onMove(drag.from, drag.to)
      setDrag(null)
    },
    onPointerCancel: () => setDrag(null),
  })
  const shift = (i) => {
    if (!drag) return 0
    if (i === drag.from) return drag.dy
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.h
    if (drag.from > drag.to && i < drag.from && i >= drag.to) return drag.h
    return 0
  }
  return (
    <ol className="p-steps-edit">
      {steps.map((s, i) => {
        const variants = Object.keys(s.variants ?? {}).length
        return (
          <li key={s.id} className={drag?.from === i ? 'dragging' : ''} style={{ transform: `translateY(${shift(i)}px)` }}>
            <span className="drag-handle" aria-label={`Move step ${i + 1}`} role="button" tabIndex={-1} {...handle(i)}>⠿</span>
            <button type="button" className="p-step-open" onClick={() => onEdit(i)}>
              <span className="p-step-n">{i + 1}</span>
              <span>
                {stepLabel(resolveStep(s, ctx))}
                {s.kind === 'output' && <span className="muted small"> · output{variants ? ` · ${variants} plan variant${variants > 1 ? 's' : ''}` : ''}</span>}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

const amountFor = (type) => (type === 'timed' ? 20 : 1)

/** Add or edit one step: a power action or an output action, with its quantity and per-plan variants. */
function StepSheet({ step, actions, plans, plan, onSave, onDelete, onClose }) {
  const [s, setS] = useState(() => step ?? { id: newConditionId(), kind: 'power', actionId: '', type: null, amount: 1 })
  const set = (changes) => setS((x) => ({ ...x, ...changes }))
  const home = plans.find((p) => p.id === s.planId) ?? plan
  const others = plans.filter((p) => p.id !== home?.id)

  const pickPower = (id) => {
    const a = actions.find((x) => x.id === id)
    if (!a) return
    const type = a.type === 'check' ? 'tap' : a.type
    set({ actionId: a.id, name: a.name, emoji: a.emoji, type, amount: amountFor(type), size: type === 'sized' ? sizesFor(a.id)[1].id : undefined })
  }
  const pickOutput = (id) => {
    const a = home?.actions.find((x) => x.id === id)
    if (a) set({ actionId: a.id, name: a.name, emoji: a.emoji, type: a.type, amount: amountFor(a.type), planId: home.id })
  }
  const setKind = (kind) => setS({ id: s.id, kind, actionId: '', type: null, amount: 1, ...(kind === 'output' && { planId: plan?.id, variants: {} }) })
  const setVariant = (planId, v) => {
    const variants = { ...s.variants }
    if (v) variants[planId] = v
    else delete variants[planId]
    set({ variants })
  }
  const n = Number(s.amount)
  const ok = s.kind === 'notify' || (s.actionId && (s.type === 'sized' ? !!s.size : Number.isInteger(n) && n >= 1)
    && Object.values(s.variants ?? {}).every((v) => Number.isInteger(Number(v.amount)) && Number(v.amount) >= 1))

  return (
    <Sheet title={step ? 'Edit step' : 'New step'} onClose={onClose}>
      <div className="form">
        <Segmented name="step-kind" options={[['power', 'Power'], ['output', 'Output'], ['notify', 'Notification']]} value={s.kind} onChange={setKind} />
        {s.kind === 'notify' ? (
          <p className="muted">
            Goes out once every step before it is done, then counts as done. As the first step, it goes out when the protocol starts.
            Write what it says in Settings (the gear) → Notifications → Custom, and pick this protocol there. Nothing is sent yet.
          </p>
        ) : s.kind === 'power' ? (
          <>
            <label className="field">
              <span>Action</span>
              <select value={s.actionId} onChange={(e) => pickPower(e.target.value)}>
                <option value="" disabled>Pick an action</option>
                {actions.map((a) => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}
              </select>
            </label>
            {s.type === 'sized' && <Segmented name="step-size" options={sizesFor(s.actionId).map((z) => [z.id, z.label])} value={s.size} onChange={(size) => set({ size })} />}
            {s.type === 'sized' && <p className="muted small">That size or bigger completes it.</p>}
            {s.type === 'timed' && <Stepper label="At least" unit="minutes" value={s.amount} min={1} step={5} onChange={(amount) => set({ amount })} />}
            {s.actionId && s.type !== 'sized' && s.type !== 'timed' && <Stepper label="How many" value={s.amount} min={1} onChange={(amount) => set({ amount })} />}
          </>
        ) : !home ? (
          <p className="muted">No goal plan is active, so there are no output actions to pick.</p>
        ) : (
          <>
            <label className="field">
              <span>Default action ({home.title})</span>
              <select value={s.actionId} onChange={(e) => pickOutput(e.target.value)}>
                <option value="" disabled>Pick an action</option>
                {home.actions.map((a) => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}
              </select>
            </label>
            {s.actionId && <Stepper label={s.type === 'timed' ? 'At least' : 'Stacks'} unit={s.type === 'timed' ? 'minutes' : undefined} value={s.amount} min={1} step={s.type === 'timed' ? 5 : 1} onChange={(amount) => set({ amount })} />}
            {others.length > 0 && (
              <fieldset className="p-variants">
                <legend>Under other goal plans</legend>
                <p className="muted small">Automatic uses the default action when a plan has it, otherwise any of that plan's output actions.</p>
                {others.map((p) => {
                  const v = s.variants?.[p.id]
                  const a = v && p.actions.find((x) => x.id === v.actionId)
                  return (
                    <div key={p.id} className="p-variant">
                      <label className="field">
                        <span>{p.title}</span>
                        <select value={v?.actionId ?? ''} onChange={(e) => {
                          const picked = p.actions.find((x) => x.id === e.target.value)
                          setVariant(p.id, picked && { actionId: picked.id, name: picked.name, emoji: picked.emoji, amount: amountFor(picked.type) })
                        }}>
                          <option value="">Automatic</option>
                          {p.actions.map((x) => <option key={x.id} value={x.id}>{x.emoji} {x.name}</option>)}
                        </select>
                      </label>
                      {a && (
                        <Stepper
                          label={a.type === 'timed' ? 'At least' : 'Stacks'} unit={a.type === 'timed' ? 'minutes' : undefined} value={v.amount} min={1} step={a.type === 'timed' ? 5 : 1}
                          onChange={(amount) => setVariant(p.id, { ...v, amount })}
                        />
                      )}
                    </div>
                  )
                })}
              </fieldset>
            )}
          </>
        )}
        <button type="button" className="btn primary" disabled={!ok} onClick={() => onSave({ ...s, amount: Number(s.amount), variants: s.variants && Object.fromEntries(Object.entries(s.variants).map(([k, v]) => [k, { ...v, amount: Number(v.amount) }])) })}>
          {step ? 'Save step' : 'Add step'}
        </button>
        {step && <DeleteButton question="Delete this step?" onDelete={onDelete} />}
      </div>
    </Sheet>
  )
}

/**
 * Create or edit a protocol. Nothing is saved until Save; a running instance then picks the change up
 * straight away. `ctx` is the protocol context, for showing steps as they'd resolve under today's plan.
 */
export default function ProtocolEditor({ protocol, actions, plans, plan, ctx, onDone }) {
  const [draft, setDraft] = useState(() => structuredClone(protocol ?? blankProtocol()))
  const [editing, setEditing] = useState(null) // step index, or 'new'
  const [saving, setSaving] = useState(false)
  const set = (changes) => setDraft((d) => ({ ...d, ...changes }))
  const original = useRef(JSON.stringify(draft))
  const dirty = JSON.stringify(draft) !== original.current
  const effects = [...CLEAR_OPTIONS, ...(ctx?.effectNames ?? [])]
  const ready = { ...draft, trigger: numbers(draft.trigger), exit: numbers(draft.exit) }
  const error = protocolError(ready)

  const save = async () => {
    if (error || saving) return
    setSaving(true)
    const fields = { title: ready.title.trim(), description: ready.description.trim(), trigger: ready.trigger, exit: ready.exit, steps: ready.steps }
    try {
      if (protocol) await saveProtocol({ id: protocol.id, ...fields })
      else await createProtocol({ ...fields, on: true })
      onDone()
    } catch (e) {
      console.error(e)
      setSaving(false)
    }
  }
  const move = (from, to) => {
    const steps = [...draft.steps]
    steps.splice(to, 0, ...steps.splice(from, 1))
    set({ steps })
  }

  return (
    <div className="p-editor">
      <div className="p-edit-head">
        <button type="button" className="btn plain small p-back" onClick={onDone}>{dirty ? 'Cancel' : '‹ Protocols'}</button>
        <button type="button" className="btn primary small" disabled={!dirty || !!error || saving} onClick={save}>Save</button>
      </div>
      <h1 className="p-title">{protocol ? 'Edit protocol' : 'New protocol'}</h1>

      <div className="form">
        <label className="field">
          <span>Title</span>
          <input value={draft.title} maxLength={40} autoComplete="off" onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="field">
          <span>Description (optional)</span>
          <textarea rows="2" value={draft.description} onChange={(e) => set({ description: e.target.value })} />
        </label>
      </div>

      <GroupEditor name="trigger" group={draft.trigger} types={TRIGGER_TYPES} actions={actions} plans={plans} effects={effects} onChange={(trigger) => set({ trigger })} />
      <GroupEditor name="exit" group={draft.exit} types={EXIT_TYPES} actions={actions} plans={plans} effects={effects} onChange={(exit) => set({ exit })} />

      <section className="p-group">
        <h2>Steps</h2>
        <p className="muted small">Suggested in this order. Only logs made after the protocol starts count, and steps can be done in any order.</p>
        {draft.steps.length > 0 && <StepList steps={draft.steps} ctx={ctx} onMove={move} onEdit={setEditing} />}
        <button type="button" className="btn small p-add" onClick={() => setEditing('new')}>+ Add step</button>
      </section>

      {dirty && error && <p className="error">{error}</p>}
      <button type="button" className="btn primary p-save" disabled={!dirty || !!error || saving} onClick={save}>Save</button>
      {protocol && (
        <div className="p-delete">
          <DeleteButton question={`Delete ${protocol.title}? Its history goes too.`} onDelete={async () => { await deleteProtocol(protocol.id); onDone() }} />
        </div>
      )}

      {editing !== null && (
        <StepSheet
          step={editing === 'new' ? null : draft.steps[editing]}
          actions={actions} plans={plans} plan={plan}
          onClose={() => setEditing(null)}
          onSave={(step) => {
            set({ steps: editing === 'new' ? [...draft.steps, step] : draft.steps.map((x, i) => (i === editing ? step : x)) })
            setEditing(null)
          }}
          onDelete={() => {
            set({ steps: draft.steps.filter((_, i) => i !== editing) })
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
