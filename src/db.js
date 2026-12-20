import Dexie from 'dexie'

const DEFAULT_ACTIONS = [
  ['mood-check', '🙂', 'Mood check', 'check'],
  ['sleep', '😴', 'Sleep', 'timed'],
  ['nap', '💤', 'Nap', 'timed'],
  ['work', '💻', 'Work', 'timed'],
  ['journaling', '📓', 'Journaling', 'timed'],
  ['distraction', '📱', 'Distraction', 'timed'],
  ['meal', '🍽️', 'Meal', 'sized'],
  ['exercise', '🏋️', 'Exercise', 'sized'],
  ['coffee', '☕', 'Coffee', 'tap'],
]

const defaultAction = ([id, emoji, name, type], order, createdAt) => ({
  id, name, emoji, type, isDefault: true, order, createdAt, deletedAt: null,
})

function openDb(name) {
  const db = new Dexie(name)
  db.version(1).stores({ actions: 'id, order', entries: 'id, actionId, start' })
  // Spec 2: Mood check added, Exercise becomes sized, Micro reps folds into Exercise · Small.
  db.version(2)
    .stores({ actions: 'id, order', entries: 'id, actionId, start' })
    .upgrade(async (tx) => {
      const at = new Date().toISOString()
      const actions = tx.table('actions')
      await actions.put(defaultAction(DEFAULT_ACTIONS[0], 0, at))
      for (const [order, def] of DEFAULT_ACTIONS.entries()) await actions.update(def[0], { order, type: def[3] })
      await actions.update('micro-reps', { deletedAt: at })
      await tx.table('entries').toCollection().modify((e) => {
        if (e.actionId === 'micro-reps') Object.assign(e, { actionId: 'exercise', name: 'Exercise', emoji: '🏋️', type: 'sized', size: 'small', updatedAt: at })
        else if (e.actionId === 'exercise' && e.type === 'tap') Object.assign(e, { type: 'sized', size: 'average', updatedAt: at })
      })
    })
  // Runs once, when a database is first created.
  db.on('populate', (tx) => {
    const at = new Date().toISOString()
    tx.table('actions').bulkAdd(DEFAULT_ACTIONS.map((def, order) => defaultAction(def, order, at)))
  })
  return db
}

const realDb = openDb('redline')
let sandboxDb = null

/** The database in use: the real log, or the debug sandbox. Importers always see the current one. */
export let db = realDb
export const inSandbox = () => db !== realDb

export function setSandbox(on) {
  if (on) sandboxDb ??= openDb('redline-sandbox')
  db = on ? sandboxDb : realDb
}

export async function wipeSandbox() {
  const wasActive = inSandbox()
  if (sandboxDb) sandboxDb.close()
  await Dexie.delete('redline-sandbox')
  sandboxDb = null
  if (wasActive) setSandbox(true)
}

/** Replaces the sandbox log with `entries`. Only ever touches the sandbox database. */
export async function loadSandbox(entries) {
  setSandbox(true)
  await sandboxDb.transaction('rw', sandboxDb.entries, async () => {
    await sandboxDb.entries.clear()
    await sandboxDb.entries.bulkAdd(entries)
  })
}

export async function exportAll() {
  const [actions, entries] = await Promise.all([db.actions.toArray(), db.entries.toArray()])
  return { exportedAt: new Date().toISOString(), sandbox: inSandbox(), actions, entries }
}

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

export async function saveCheck(answers) {
  const at = now()
  const entry = {
    id: newId(), actionId: 'mood-check', name: 'Mood check', emoji: '🙂', type: 'check',
    start: at, end: null, size: null, answers, createdAt: at, updatedAt: at,
  }
  await db.entries.add(entry)
  return { message: '🙂 Mood check saved', undo: () => db.entries.delete(entry.id) }
}

export const saveEntry = (id, changes) => db.entries.update(id, { ...changes, updatedAt: now() })
export const deleteEntry = (id) => db.entries.delete(id)

export function createAction({ name, emoji, type, scoring = null }) {
  return db.transaction('rw', db.actions, async () => {
    const last = await db.actions.orderBy('order').last()
    await db.actions.add({
      id: newId(), name, emoji, type, scoring, isDefault: false, order: (last?.order ?? -1) + 1, createdAt: now(), deletedAt: null,
    })
  })
}

export const updateAction = (id, { name, emoji, scoring = null }) => db.actions.update(id, { name, emoji, scoring })
// Soft delete, so old entries still resolve.
export const deleteAction = (id) => db.actions.update(id, { deletedAt: now() })
