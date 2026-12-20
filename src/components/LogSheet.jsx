import { useState } from 'react'
import { createAction, deleteAction, updateAction } from '../db'
import { sizesFor } from '../format'
import { useLongPress } from '../hooks'
import ActionForm from './ActionForm'
import Sheet from './Sheet'

function Tile({ action, running, onTap, onEdit }) {
  const press = useLongPress(action.isDefault ? null : onEdit, { onTap })
  return (
    <button type="button" className="tile" {...press}>
      <span className="tile-emoji">{action.emoji}</span>
      <span className="tile-name">{action.name}</span>
      {running && <span className="dot" role="img" aria-label="running" />}
    </button>
  )
}

export default function LogSheet({ actions, runningIds, onLog, onCheck, onClose }) {
  const [view, setView] = useState({ name: 'grid' })
  const toGrid = () => setView({ name: 'grid' })

  if (view.name === 'size') {
    return (
      <Sheet key="log" title={`${view.action.emoji} ${view.action.name}`} onClose={onClose}>
        <div className="sizes">
          {sizesFor(view.action.id).map((s) => (
            <button type="button" key={s.id} className="btn" onClick={() => onLog(view.action, s.id)}>{s.label}</button>
          ))}
        </div>
      </Sheet>
    )
  }

  if (view.name === 'form') {
    const { action } = view
    return (
      <Sheet key="log" title={action ? 'Edit action' : 'New action'} onClose={onClose}>
        <ActionForm
          action={action}
          onSave={async (values) => {
            await (action ? updateAction(action.id, values) : createAction(values))
            toGrid()
          }}
          onDelete={async () => {
            await deleteAction(action.id)
            toGrid()
          }}
        />
      </Sheet>
    )
  }

  return (
    <Sheet key="log" title="Log action" onClose={onClose}>
      <div className="grid">
        {actions.map((action) => (
          <Tile
            key={action.id}
            action={action}
            running={runningIds.has(action.id)}
            onTap={() => (action.type === 'check' ? onCheck() : action.type === 'sized' ? setView({ name: 'size', action }) : onLog(action))}
            onEdit={() => setView({ name: 'form', action })}
          />
        ))}
        <button type="button" className="tile tile-new" onClick={() => setView({ name: 'form' })}>
          <span className="tile-emoji">+</span>
          <span className="tile-name">New action</span>
        </button>
      </div>
    </Sheet>
  )
}
