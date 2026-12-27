import { minutesLeft } from '../format'
import Sheet from './Sheet'

const stateOf = (p) => (p.left != null ? minutesLeft(p.left) : p.state ?? (p.running ? 'running' : ''))
const signed = (v) => (v > 0 ? `+${v}` : `${v}`)

export default function EffectsSheet({ effects, timers, onClose }) {
  const rows = [...effects.map((p) => ({ ...p, effect: true })), ...timers.map((p) => ({ ...p, clears: "Can't be cleared, runs out on its own" }))]
  return (
    <Sheet title="Active effects" onClose={onClose}>
      {rows.length === 0 && <p className="empty">Nothing active right now.</p>}
      <ul className="effects-list">
        {rows.map((p) => (
          <li key={p.key}>
            <span className={`ring${p.effect && p.value < 0 ? '' : ' silver'}`}>{p.emoji}</span>
            <span className="effects-text">
              <span className="row-name">{p.name}</span>
              <span className="muted">{p.clears}</span>
            </span>
            <span className="effects-num">
              <b className={p.value < 0 ? 'red' : ''}>{signed(p.value)}</b>
              <span>{stateOf(p)}</span>
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
