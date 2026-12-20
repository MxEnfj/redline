import Dexie from 'dexie'

export const db = new Dexie('redline')

db.version(1).stores({
  actions: 'id, order',
  entries: 'id, actionId, start',
})

const DEFAULT_ACTIONS = [
  ['sleep', '😴', 'Sleep', 'timed'],
  ['nap', '💤', 'Nap', 'timed'],
  ['work', '💻', 'Work', 'timed'],
  ['journaling', '📓', 'Journaling', 'timed'],
  ['distraction', '📱', 'Distraction', 'timed'],
  ['meal', '🍽️', 'Meal', 'sized'],
  ['coffee', '☕', 'Coffee', 'tap'],
  ['micro-reps', '💪', 'Micro reps', 'tap'],
  ['exercise', '🏋️', 'Exercise', 'tap'],
]

// Runs once, when the database is first created.
db.on('populate', (tx) => {
  const createdAt = new Date().toISOString()
  tx.table('actions').bulkAdd(
    DEFAULT_ACTIONS.map(([id, emoji, name, type], order) => ({
      id, name, emoji, type, isDefault: true, order, createdAt, deletedAt: null,
    })),
  )
})

// randomUUID only exists on https and localhost; the fallback covers testing over a local network.
const newId = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

const now = () => new Date().toISOString()

/**
 * Logs an action by its type. A timed action that is already running gets ended instead.
 * Returns what happened and a function that undoes it.
 */
export function logAction(action, size = null) {
  return db.transaction('rw', db.entries, async () => {
    if (action.type === 'timed') {
      const running = await db.entries.where('actionId').equals(action.id).filter((e) => e.end === null).first()
      if (running) return endEntry(running)
    }
    const at = now()
    const entry = {
      id: newId(),
      actionId: action.id,
      name: action.name,
      emoji: action.emoji,
      type: action.type,
      start: at,
      end: null,
      size,
      createdAt: at,
      updatedAt: at,
    }
    await db.entries.add(entry)
    return {
      message: `${entry.emoji} ${entry.name} ${entry.type === 'timed' ? 'started' : 'logged'}`,
      undo: () => db.entries.delete(entry.id),
    }
  })
}

export async function endEntry(entry) {
  const at = now()
  await db.entries.update(entry.id, { end: at, updatedAt: at })
  return {
    message: `${entry.emoji} ${entry.name} ended`,
    undo: () => db.entries.update(entry.id, { end: null, updatedAt: now() }),
  }
}

export const saveEntry = (id, changes) => db.entries.update(id, { ...changes, updatedAt: now() })
export const deleteEntry = (id) => db.entries.delete(id)

export function createAction({ name, emoji, type }) {
  return db.transaction('rw', db.actions, async () => {
    const last = await db.actions.orderBy('order').last()
    await db.actions.add({
      id: newId(), name, emoji, type, isDefault: false, order: (last?.order ?? -1) + 1, createdAt: now(), deletedAt: null,
    })
  })
}

export const updateAction = (id, { name, emoji }) => db.actions.update(id, { name, emoji })
// Soft delete, so old entries still resolve.
export const deleteAction = (id) => db.actions.update(id, { deletedAt: now() })
