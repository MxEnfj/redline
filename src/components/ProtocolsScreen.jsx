import { useState } from 'react'
import { time } from '../format'
import { groupSummary, stepCount } from '../protocols'
import { ProtocolIcon } from './Icons'
import ProtocolEditor from './ProtocolEditor'

/** "Active · step 3/7" or "Snoozed until 14:30 · step 3/7". */
const activeLine = (v) => {
  const { label } = stepCount(v.steps)
  return v.instance.status === 'snoozed' ? `Snoozed until ${time(v.instance.snoozeUntil)} · step ${label}` : `Active · step ${label}`
}

/**
 * The third tab: active protocols first, then every protocol with its switch and "Start now", then the
 * editor in place of the list. `views` come from evaluateProtocols.
 */
export default function ProtocolsScreen({ views, actions, plans, plan, ctx, onToggle, onStart }) {
  const [editing, setEditing] = useState(null) // { protocol } or { protocol: null } for a new one
  const open = views.filter((v) => v.instance)

  if (editing) {
    const live = editing.protocol && views.find((v) => v.protocol.id === editing.protocol.id)?.protocol
    return <ProtocolEditor key={editing.protocol?.id ?? 'new'} protocol={live ?? null} actions={actions} plans={plans} plan={plan} ctx={ctx} onDone={() => setEditing(null)} />
  }

  return (
    <div className="p-library">
      <h1 className="p-title">Protocols</h1>

      <section className="p-section">
        <h2>Active</h2>
        {open.length ? (
          <ul className="p-list">
            {open.map((v) => (
              <li key={v.protocol.id}>
                <button type="button" className="p-open" onClick={() => setEditing({ protocol: v.protocol })}>
                  <ProtocolIcon size={26} />
                  <span className="p-text">
                    <b>{v.protocol.title}</b>
                    <span className={v.instance.status === 'active' ? 'p-live' : 'muted'}>{activeLine(v)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted p-none">No active protocols currently</p>
        )}
      </section>

      <section className="p-section">
        <h2>All protocols</h2>
        {views.length ? (
          <ul className="p-list">
            {views.map((v) => {
              const p = v.protocol
              const running = v.instance?.status === 'active'
              return (
                <li key={p.id} className={`p-row${p.on ? '' : ' off'}`}>
                  <button type="button" className="p-open" onClick={() => setEditing({ protocol: p })}>
                    <ProtocolIcon size={26} />
                    <span className="p-text">
                      <b>{p.title}</b>
                      <span className="muted">{groupSummary(p.trigger, ctx) || 'No trigger'}</span>
                    </span>
                  </button>
                  <button type="button" className="btn small p-start" disabled={!p.on || running} onClick={() => onStart(p)}>
                    {running ? 'Active' : 'Start now'}
                  </button>
                  <input type="checkbox" role="switch" className="p-switch" aria-label={`${p.title} on`} checked={p.on} onChange={(e) => onToggle(p, e.target.checked)} />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted p-none">No protocols yet.</p>
        )}
      </section>

      <button type="button" className="btn p-new" onClick={() => setEditing({ protocol: null })}>+ New protocol</button>
    </div>
  )
}
