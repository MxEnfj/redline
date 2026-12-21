import { time } from '../format'

const STATES = {
  off: 'idle (switched off)',
  armed: 'armed (waiting for its trigger)',
  exited: 'exited (trigger must turn false once)',
  active: 'active',
  snoozed: 'snoozed',
}
const yes = (ok) => <b className={ok ? 'dbg-yes' : 'dbg-no'}>{ok ? 'true' : 'false'}</b>

function Group({ title, group, logic }) {
  return (
    <>
      <tr className="dbg-total"><th>{title} ({logic})</th><td>{yes(group.ok)}</td><td /></tr>
      {group.results.map((r) => (
        <tr key={r.condition.id}>
          <th>{r.summary}</th>
          <td>{yes(r.ok)}</td>
          <td className="muted">{r.now}</td>
        </tr>
      ))}
    </>
  )
}

/** Debug: every protocol's conditions right now, its state, and buttons that force it. */
export default function ProtocolDebug({ views, onForce, onExit, onEndSnooze }) {
  if (!views.length) return <p className="small muted">No protocols.</p>
  return views.map((v) => {
    const { protocol: p, instance: i } = v
    return (
      <div className="dbg-protocol" key={p.id}>
        <p className="small"><b>{p.title}</b> · <span className="muted">{STATES[v.state]}{i?.status === 'snoozed' ? ` until ${time(i.snoozeUntil)}` : ''}</span></p>
        <table className="dbg-table">
          <tbody>
            <Group title="Trigger" group={v.trigger} logic={p.trigger.logic} />
            <Group title="Exit" group={v.exit} logic={p.exit.logic} />
          </tbody>
        </table>
        {v.last?.status === 'exited' && !i && <p className="small muted">Last exit {time(v.last.exitedAt)}: {v.last.reason}{v.last.rearmedAt ? ` · re-armed ${time(v.last.rearmedAt)}` : ''}</p>}
        <div className="dbg-buttons">
          <button type="button" className="btn small" disabled={!p.on || i?.status === 'active'} onClick={() => onForce(p)}>Force activate</button>
          <button type="button" className="btn small" disabled={!i} onClick={() => onExit(i)}>Force exit</button>
          <button type="button" className="btn small" disabled={i?.status !== 'snoozed'} onClick={() => onEndSnooze(i)}>End snooze now</button>
        </div>
      </div>
    )
  })
}
