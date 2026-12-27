import { useState } from 'react'
import { createAction, deleteAction, linkEffects, saveTuning, updateAction } from '../db'
import { sizesFor } from '../format'
import { useLongPress } from '../hooks'
import { tileRate } from '../rates'
import ActionForm from './ActionForm'
import { TrashIcon } from './Icons'
import Sheet from './Sheet'
import TuningForm from './TuningForm'

function Tile({ action, running, onTap, onEdit }) {
  const rate = tileRate(action)
  const press = useLongPress(onEdit, { onTap })
  return (
    <button type="button" className="tile" {...press}>
      <span className="tile-emoji">{action.emoji}</span>
      <span className="tile-name">{action.name}</span>
      {rate && <span className={`tile-rate ${rate.tone}`}>{rate.text}</span>}
      {running && <span className="dot" role="img" aria-label="running" />}
    </button>
  )
}

export default function LogSheet({ actions, effects, runningIds, onLog, onCheck, onClose }) {
  const [view, setView] = useState({ name: 'grid' })
  const [confirmDelete, setConfirmDelete] = useState(false)
  const toGrid = () => {
    setConfirmDelete(false)
    setView({ name: 'grid' })
  }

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

  if (view.name === 'tuning') {
    const { action } = view
    return (
      <Sheet key="log" title={`${action.emoji} ${action.name}`} onClose={onClose}>
        <TuningForm action={action} onSave={async (tuning) => { await saveTuning(action.id, tuning); toGrid() }} />
      </Sheet>
    )
  }

  if (view.name === 'form') {
    const { action } = view
    return (
      <Sheet
        key="log"
        title={action ? 'Edit action' : 'New action'}
        onClose={onClose}
        extra={action && (
          <button type="button" className="round-btn" aria-label={`Delete ${action.name}`} onClick={() => setConfirmDelete(true)}>
            <TrashIcon />
          </button>
        )}
      >
        <ActionForm
          action={action}
          effects={effects}
          confirmDelete={confirmDelete}
          onKeep={() => setConfirmDelete(false)}
          onSave={async (values, links) => {
            const id = action?.id ?? (await createAction(values))
            if (action) await updateAction(id, values)
            await linkEffects(id, links)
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
    <Sheet key="log" title="Log power" onClose={onClose}>
      <div className="grid">
        {actions.map((action) => (
          <Tile
            key={action.id}
            action={action}
            running={runningIds.has(action.id)}
            onTap={() => (action.type === 'check' ? onCheck() : action.type === 'sized' ? setView({ name: 'size', action }) : onLog(action))}
            onEdit={() => setView({ name: action.isDefault ? 'tuning' : 'form', action })}
          />
        ))}
        <button type="button" className="tile tile-new" onClick={() => setView({ name: 'form' })}>
          <span className="tile-emoji">+</span>
          <span className="tile-name">New action</span>
        </button>
      </div>
      <p className="muted small output-hint">Long press an action to change its numbers.</p>
    </Sheet>
  )
}
