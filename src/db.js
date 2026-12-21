import Dexie from 'dexie'
import { defaultPlans, linkWeights, shares, withAction } from './output'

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

/** The plans and which one is active, as two timelines. Every edit adds a row, so past days keep theirs. */
const seedPlans = (tx) => {
  const at = new Date().toISOString()
  const plans = defaultPlans()
  return Promise.all([
    tx.table('planVersions').add({ at, plans }),
    tx.table('planSwitches').add({ at, planId: plans[0].id, mode: 'now', after: null }),
  ])
}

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
  // Spec 4: goal plans. Only adds tables; the log stays as it is.
  db.version(3)
    .stores({ actions: 'id, order', entries: 'id, actionId, start', planVersions: '++id', planSwitches: '++id' })
    .upgrade(seedPlans)
  // Runs once, when a database is first created.
  db.on('populate', (tx) => {
    const at = new Date().toISOString()
    tx.table('actions').bulkAdd(DEFAULT_ACTIONS.map((def, order) => defaultAction(def, order, at)))
    seedPlans(tx)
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

/** Replaces everything in the sandbox but its actions: log and plan history (debug). */
export async function loadSandboxHistory({ entries, planVersions, planSwitches }) {
  setSandbox(true)
  const { entries: log, planVersions: versions, planSwitches: switches } = sandboxDb
  await sandboxDb.transaction('rw', log, versions, switches, async () => {
    await Promise.all([log.clear(), versions.clear(), switches.clear()])
    await Promise.all([log.bulkAdd(entries), versions.bulkAdd(planVersions), switches.bulkAdd(planSwitches)])
  })
}

export async function exportAll() {
  const [actions, entries, planVersions, planSwitches] = await Promise.all(
    [db.actions, db.entries, db.planVersions, db.planSwitches].map((t) => t.toArray()),
  )
  return { exportedAt: new Date().toISOString(), sandbox: inSandbox(), actions, entries, planVersions, planSwitches }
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

// ---------- Output ----------

const outputEntry = (action, planId, { start, end = null, quantity = null }) => {
  const at = now()
  return {
    id: newId(), kind: 'output', actionId: action.id, planId, name: action.name, emoji: action.emoji, type: action.type,
    start, end, size: null, quantity, voided: false, voidedAt: null, createdAt: at, updatedAt: at,
  }
}

/** Logs `quantity` stacks of a counted action, or starts a time based one (ends it if it's running). */
export function logOutput(action, planId, quantity = null) {
  return db.transaction('rw', db.entries, async () => {
    if (action.type === 'timed') {
      const running = await db.entries.where('actionId').equals(action.id).filter((e) => e.end === null && !e.voided).first()
      if (running) return endEntry(running)
    }
    const entry = outputEntry(action, planId, { start: now(), quantity: action.type === 'counted' ? quantity : null })
    await db.entries.add(entry)
    return {
      message: `${entry.emoji} ${entry.name} ${entry.type === 'timed' ? 'started' : `×${quantity} logged`}`,
      undo: () => db.entries.delete(entry.id),
    }
  })
}

/** Debug: an entry at any time. `start` and `end` are ISO. */
export const addOutput = (action, planId, fields) => db.entries.add(outputEntry(action, planId, fields))

/** Applies `change` to a copy of the plans and saves it as a new version. */
const editPlans = (change) =>
  db.transaction('rw', db.planVersions, async () => {
    const last = await db.planVersions.orderBy('id').last()
    const plans = structuredClone(last.plans)
    change(plans)
    await db.planVersions.add({ at: now(), plans })
  })
const editPlan = (id, change) => editPlans((plans) => change(plans.find((p) => p.id === id)))

export async function createPlan({ title, description }) {
  const id = newId()
  await editPlans((plans) => plans.push({ id, title, description, weightMode: 'equal', deletedAt: null, actions: [] }))
  return id
}
export const updatePlan = (id, changes) => editPlan(id, (p) => Object.assign(p, changes))

/** Saves an output action into a plan, new or not. `weight` moves its slider, the others follow. */
export const saveOutputAction = (planId, { weight, ...fields }) =>
  editPlan(planId, (p) => {
    let i = p.actions.findIndex((a) => a.id === fields.id)
    if (i < 0) {
      p.actions = withAction(p.actions, { ...fields, id: newId() })
      i = p.actions.length - 1
    } else Object.assign(p.actions[i], fields)
    if (weight != null) linkWeights(shares(p.actions, 'custom'), i, weight).forEach((w, j) => (p.actions[j].weight = w))
  })
export const deleteOutputAction = (planId, id) => editPlan(planId, (p) => (p.actions = p.actions.filter((a) => a.id !== id)))
export const saveWeights = (planId, weightMode, weights) =>
  editPlan(planId, (p) => {
    p.weightMode = weightMode
    p.actions.forEach((a) => (a.weight = weights[a.id] ?? a.weight))
  })

/**
 * Makes a plan active. `mode` 'now': from this output day, and `voidIds` (today's entries, for a reset)
 * stay in the log without counting. 'next': from the next output day. `after` is when today started.
 */
export function switchPlan({ planId, title, mode, after, voidIds = [] }) {
  return db.transaction('rw', db.entries, db.planSwitches, async () => {
    const at = now()
    const before = (await db.entries.bulkGet(voidIds)).filter(Boolean)
    for (const e of before) {
      await db.entries.update(e.id, { voided: true, voidedAt: at, updatedAt: at, ...(e.type === 'timed' && e.end === null && { end: at }) })
    }
    const id = await db.planSwitches.add({ at, planId, mode, after: new Date(after).toISOString() })
    return {
      message: mode === 'next' ? `${title} starts next output day` : `Plan: ${title}`,
      undo: () =>
        db.transaction('rw', db.entries, db.planSwitches, async () => {
          await db.planSwitches.delete(id)
          for (const e of before) await db.entries.update(e.id, { voided: false, voidedAt: null, end: e.end, updatedAt: now() })
        }),
    }
  })
}

/**
 * Deletes a plan (soft, so past days still resolve). If it was active, today keeps it when something is
 * already logged and `replacement` takes over next output day; otherwise it takes over now.
 */
export async function deletePlan(id, replacement) {
  await updatePlan(id, { deletedAt: now() })
  if (replacement) await switchPlan(replacement)
}
