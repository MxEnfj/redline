import Dexie from 'dexie'
import { TABLES, toFile } from './backup'
import { defaultPlans, linkWeights, shares, withAction } from './output'
import { defaultProtocol } from './protocols'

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

/** Spec 6: the one protocol template, switched off. */
const seedProtocols = (tx) => tx.table('protocols').add({ ...defaultProtocol(), createdAt: new Date().toISOString() })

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
  // Spec 6: protocols and their instances. Which steps are done is never stored.
  db.version(4)
    .stores({
      actions: 'id, order', entries: 'id, actionId, start', planVersions: '++id', planSwitches: '++id',
      protocols: 'id, order', protocolInstances: '++id, protocolId',
    })
    .upgrade(seedProtocols)
  // Settings (the gear). Only adds a table; notes and tuned numbers live in the tables above.
  db.version(5).stores({ settings: 'key' })
  // Custom effects, and what was here before the last loaded file. Only adds tables.
  db.version(6).stores({ effects: 'id', backups: 'key' })
  // Runs once, when a database is first created.
  db.on('populate', (tx) => {
    const at = new Date().toISOString()
    tx.table('actions').bulkAdd(DEFAULT_ACTIONS.map((def, order) => defaultAction(def, order, at)))
    seedPlans(tx)
    seedProtocols(tx)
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
  await sandboxDb.transaction('rw', sandboxDb.entries, sandboxDb.protocolInstances, async () => {
    await Promise.all([sandboxDb.entries.clear(), sandboxDb.protocolInstances.clear()])
    await sandboxDb.entries.bulkAdd(entries)
  })
}

/** Replaces everything in the sandbox but its actions: log and plan history (debug). */
export async function loadSandboxHistory({ entries, planVersions, planSwitches }) {
  setSandbox(true)
  const { entries: log, planVersions: versions, planSwitches: switches, protocolInstances: instances } = sandboxDb
  await sandboxDb.transaction('rw', log, versions, switches, instances, async () => {
    await Promise.all([log.clear(), versions.clear(), switches.clear(), instances.clear()])
    await Promise.all([log.bulkAdd(entries), versions.bulkAdd(planVersions), switches.bulkAdd(planSwitches)])
  })
}

// ---------- The whole history, to a file and back ----------

const readTables = async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await db.table(t).toArray()])))
const allTables = () => [...TABLES, 'backups'].map((t) => db.table(t))

export const exportAll = async () => toFile(await readTables(), { at: new Date().toISOString(), sandbox: inSandbox() })

async function replaceTables(tables) {
  // What was here stays, running timers included, so a load can be undone.
  await db.backups.put({ key: 'before-load', at: new Date().toISOString(), tables: await readTables() })
  await Promise.all(TABLES.map((t) => db.table(t).clear()))
  await Promise.all(TABLES.map((t) => db.table(t).bulkAdd(tables[t] ?? [])))
}

/** Puts back what was here before the last load. What's here now takes its place, so it works both ways. */
export const undoLoad = () =>
  db.transaction('rw', allTables(), async () => {
    const before = await db.backups.get('before-load')
    if (before) await replaceTables(before.tables)
  })

/** Replaces everything with the tables of a file (see readFile). All of it goes in, or nothing changes. */
export const loadAll = (tables) =>
  db.transaction('rw', allTables(), async (tx) => {
    await replaceTables(tables)
    // Files from older versions can miss what later ones added.
    const at = new Date().toISOString()
    const here = new Set(tables.actions.map((a) => a.id))
    await db.actions.bulkAdd(DEFAULT_ACTIONS.map((def, order) => defaultAction(def, order, at)).filter((a) => !here.has(a.id)))
    if (!tables.planVersions.length || !tables.planSwitches.length) {
      await Promise.all([db.planVersions.clear(), db.planSwitches.clear()])
      await seedPlans(tx)
    }
  })

export const saveSetting = (key, value) => db.settings.put({ key, value })

// randomUUID only exists on https and localhost; the fallback covers testing over a local network.
export const newId = () =>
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

/** A note: something that happened, with a time. It never changes Power or the Action Score. */
export async function addNote({ title, text }) {
  const at = now()
  const entry = {
    id: newId(), actionId: 'note', name: title || 'Note', emoji: '📝', type: 'note', title, text,
    start: at, end: null, size: null, createdAt: at, updatedAt: at,
  }
  await db.entries.add(entry)
  return { message: '📝 Note saved', undo: () => db.entries.delete(entry.id) }
}

export const saveEntry = (id, changes) => db.entries.update(id, { ...changes, updatedAt: now() })
export const deleteEntry = (id) => db.entries.delete(id)

export function createAction({ name, emoji, type, scoring = null }) {
  return db.transaction('rw', db.actions, async () => {
    const last = await db.actions.orderBy('order').last()
    const id = newId()
    await db.actions.add({
      id, name, emoji, type, scoring, isDefault: false, order: (last?.order ?? -1) + 1, createdAt: now(), deletedAt: null,
    })
    return id
  })
}

export const updateAction = (id, { name, emoji, scoring = null }) => db.actions.update(id, { name, emoji, scoring })
/** A default action's own numbers: only what differs from the shipped ones, or null for none. */
export const saveTuning = (id, tuning) => db.actions.update(id, { tuning })
// Soft delete, so old entries still resolve.
export const deleteAction = (id) => db.actions.update(id, { deletedAt: now() })

// ---------- Custom effects ----------

/** Creates an effect, or saves an edit when it has an id. */
export const saveEffect = ({ id, ...fields }) =>
  id ? db.effects.update(id, fields) : db.effects.add({ id: newId(), ...fields, createdAt: now(), deletedAt: null })
// Soft delete, so the days it was active keep their score.
export const deleteEffect = (id) => db.effects.update(id, { deletedAt: now() })

/** What logging one action does to each effect: `links` is { effectId: 'starts' | 'clears' | '' }. */
export const linkEffects = (actionId, links) =>
  db.transaction('rw', db.effects, async () => {
    for (const [id, link] of Object.entries(links)) {
      const f = await db.effects.get(id)
      if (!f) continue
      const set = (ids, on) => [...ids.filter((x) => x !== actionId), ...(on ? [actionId] : [])]
      await db.effects.update(id, { startedBy: set(f.startedBy, link === 'starts'), clearedBy: set(f.clearedBy, link === 'clears') })
    }
  })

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

// ---------- Protocols ----------
// Times come from the caller (the engine's now), so the debug time override drives protocols too.

const isOpen = (i) => i.status !== 'exited'
const openInstance = (protocolId) => db.protocolInstances.where('protocolId').equals(protocolId).filter(isOpen).first()

export function createProtocol(fields) {
  return db.transaction('rw', db.protocols, async () => {
    const last = await db.protocols.orderBy('order').last()
    const id = newId()
    await db.protocols.add({ ...fields, id, order: (last?.order ?? -1) + 1, createdAt: now() })
    return id
  })
}

/** Saves an edit. A running instance picks it up straight away, since its steps are read from here. */
export const saveProtocol = ({ id, ...fields }) => db.protocols.update(id, fields)

export const deleteProtocol = (id) =>
  db.transaction('rw', db.protocols, db.protocolInstances, async () => {
    await db.protocolInstances.where('protocolId').equals(id).delete()
    await db.protocols.delete(id)
  })

const exitInstance = (id, at, reason) =>
  db.protocolInstances.where('id').equals(id).filter(isOpen).modify({ status: 'exited', exitedAt: at, reason, snoozeUntil: null })

/** Off is the only full stop: it also ends the active instance. */
export const setProtocolOn = (id, on, at) =>
  db.transaction('rw', db.protocols, db.protocolInstances, async () => {
    await db.protocols.update(id, { on })
    if (!on) {
      const open = await openInstance(id)
      if (open) await exitInstance(open.id, at, 'Turned off')
    }
  })

/** "Start now": activates whatever the conditions, or brings back a snoozed one. Never while switched off. */
export const startProtocol = (protocolId, at, how = 'manual') =>
  db.transaction('rw', db.protocols, db.protocolInstances, async () => {
    const p = await db.protocols.get(protocolId)
    if (!p?.on) return
    const open = await openInstance(protocolId)
    if (open?.status === 'snoozed') return db.protocolInstances.update(open.id, { status: 'active', snoozeUntil: null })
    if (!open) await db.protocolInstances.add({ protocolId, activatedAt: at, how, fired: [], status: 'active', snoozeUntil: null, exitedAt: null, reason: null, rearmedAt: null })
  })

export async function snoozeInstance(instance, hours, at, title) {
  const until = new Date(Date.parse(at) + hours * 3600000).toISOString()
  await db.protocolInstances.update(instance.id, { status: 'snoozed', snoozeUntil: until })
  return {
    message: `${title} snoozed for ${hours === 24 ? '1d' : `${hours}h`}`,
    undo: () => db.protocolInstances.where('id').equals(instance.id).filter((i) => i.status === 'snoozed').modify({ status: 'active', snoozeUntil: null }),
  }
}

/** Debug: end a snooze now. The engine then resumes or exits it, as it would have. */
export const endSnooze = (id, at) => db.protocolInstances.where('id').equals(id).filter((i) => i.status === 'snoozed').modify({ snoozeUntil: at })
export const forceExit = (id, at) => exitInstance(id, at, 'Forced exit (debug)')

/**
 * Stores what evaluateProtocols decided. Each change checks it still applies, so running this twice on
 * the same data never makes two instances.
 */
export const applyProtocolChanges = (changes) =>
  db.transaction('rw', db.protocols, db.protocolInstances, async () => {
    for (const c of changes) {
      if (c.type === 'activate') {
        const p = await db.protocols.get(c.protocolId)
        if (!p?.on || (await openInstance(c.protocolId))) continue
        await db.protocolInstances.add({ protocolId: c.protocolId, activatedAt: c.at, how: 'trigger', fired: c.fired, status: 'active', snoozeUntil: null, exitedAt: null, reason: null, rearmedAt: null })
      } else if (c.type === 'exit') await exitInstance(c.id, c.at, c.reason)
      else if (c.type === 'resume') await db.protocolInstances.where('id').equals(c.id).filter((i) => i.status === 'snoozed').modify({ status: 'active', snoozeUntil: null })
      else if (c.type === 'rearm') await db.protocolInstances.where('id').equals(c.id).filter((i) => i.status === 'exited' && !i.rearmedAt).modify({ rearmedAt: c.at })
    }
  })
