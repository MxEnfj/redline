// Saving the whole history to one file and reading it back. Pure: db.js does the storing.
import { runEngine } from './engine.js'
import { runOutput } from './output.js'
import { evaluateProtocols } from './protocols.js'
import { dayKey, time } from './format.js'

/** Everything the app stores, in the order it appears in the file. */
export const TABLES = ['entries', 'actions', 'effects', 'planVersions', 'planSwitches', 'protocols', 'protocolInstances', 'settings']
/** Raise it when a file could no longer be read by an older app. */
export const FORMAT = 1

const isRunning = (e) => e.type === 'timed' && e.end === null
const notDeleted = (x) => !x.deletedAt

/** "redline-history-2026-12-27-1435.json": says what it is and when, wherever it ends up. */
export const fileName = (at, sandbox = false) => `redline-${sandbox ? 'sandbox' : 'history'}-${dayKey(at)}-${time(at).replace(':', '')}.json`

/** The file's contents. Running timers are left out: the time they'd show later would be wrong. */
export function toFile(tables, { at, sandbox = false }) {
  const all = Object.fromEntries(TABLES.map((t) => [t, tables[t] ?? []]))
  all.entries = all.entries.filter((e) => !isRunning(e))
  return { app: 'redline', format: FORMAT, exportedAt: at, sandbox, contains: Object.fromEntries(TABLES.map((t) => [t, all[t].length])), ...all }
}

const text = (v) => typeof v === 'string' && v !== ''
const date = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v))
const list = (v) => Array.isArray(v)
// What every row needs for the app to run on it.
const CHECKS = {
  entries: (e) => text(e.id) && text(e.actionId) && text(e.type) && text(e.name) && typeof e.emoji === 'string' && date(e.start) && (e.end == null || date(e.end)),
  actions: (a) => text(a.id) && text(a.name) && text(a.type) && typeof a.emoji === 'string',
  effects: (f) => text(f.id) && text(f.name) && typeof f.emoji === 'string' && Number.isFinite(f.value) && (f.mins === null || Number.isFinite(f.mins)) && list(f.startedBy) && list(f.clearedBy) && date(f.createdAt),
  planVersions: (v) => date(v.at) && list(v.plans) && v.plans.every((p) => text(p?.id) && list(p.actions)),
  planSwitches: (s) => date(s.at) && text(s.planId),
  protocols: (p) => text(p.id) && typeof p.title === 'string' && list(p.steps) && list(p.trigger?.conditions) && list(p.exit?.conditions),
  protocolInstances: (i) => text(i.protocolId) && date(i.activatedAt),
  settings: (s) => text(s.key),
}
const NAMES = {
  entries: 'a log entry', actions: 'an action', effects: 'an effect', planVersions: 'a goal plan', planSwitches: 'a goal plan',
  protocols: 'a protocol', protocolInstances: 'a protocol', settings: 'a setting',
}

/**
 * Reads a saved file. Returns `{ tables, about }`, or throws an Error whose message can be shown as is.
 * Files saved by the older "Export" button (no `app` mark, fewer tables) work too.
 */
export function readFile(contents, now = Date.now()) {
  let data
  try {
    data = JSON.parse(contents)
  } catch {
    throw new Error("That isn't a Redline history file.")
  }
  const old = data?.app === undefined && date(data?.exportedAt)
  if (!(data?.app === 'redline' || old) || !list(data.entries) || !list(data.actions)) throw new Error("That isn't a Redline history file.")
  if (data.format > FORMAT) throw new Error('That file was saved by a newer version of Redline. Update the app, then try again.')

  const tables = {}
  for (const t of TABLES) {
    const rows = data[t] ?? []
    if (!list(rows) || !rows.every((r) => r && typeof r === 'object' && CHECKS[t](r))) throw new Error(`That file looks damaged: ${NAMES[t]} in it can't be read.`)
    const ids = rows.map((r) => r.id ?? r.key).filter((id) => id !== undefined)
    if (new Set(ids).size !== ids.length) throw new Error(`That file looks damaged: ${NAMES[t]} is in it twice.`)
    tables[t] = rows
  }
  const running = tables.entries.filter(isRunning).length
  tables.entries = tables.entries
    .filter((e) => !isRunning(e))
    .map((e) => ({ ...e, end: e.end ?? null, createdAt: e.createdAt ?? e.start, updatedAt: e.updatedAt ?? e.start }))

  // A last look: if the app's own engines can't get through it, it never reaches the log.
  try {
    const { entries, actions, effects: ownFx, planVersions: versions, planSwitches: switches, protocols, protocolInstances: instances } = tables
    runEngine({ entries, actions, ownFx, now })
    if (versions.length && switches.length) {
      const { today } = runOutput({ entries, versions, switches, now })
      const ctx = { now, livePower: 50, avgPower: 50, baseline: 50, actionScore: 0, effects: new Set(), entries, todayStart: today.start, plan: today.plan, actionsById: new Map() }
      evaluateProtocols({ protocols, instances, ctx })
    }
  } catch (error) {
    console.error(error)
    throw new Error("That file looks damaged: the scores can't be worked out from it.", { cause: error })
  }
  return { tables, about: { savedAt: data.exportedAt ?? null, sandbox: !!data.sandbox, running, ...describe(tables) } }
}

/** What's in a set of tables, for the summary shown before loading. */
export function describe(tables) {
  const starts = tables.entries.map((e) => Date.parse(e.start))
  const min = starts.reduce((a, b) => Math.min(a, b), Infinity)
  const max = starts.reduce((a, b) => Math.max(a, b), -Infinity)
  return {
    entries: tables.entries.length,
    notes: tables.entries.filter((e) => e.type === 'note').length,
    from: starts.length ? min : null,
    to: starts.length ? max : null,
    actions: tables.actions.filter((a) => !a.isDefault && notDeleted(a)).length,
    effects: tables.effects.filter(notDeleted).length,
    plans: (tables.planVersions.reduce((a, b) => (a && a.id > b.id ? a : b), null)?.plans ?? []).filter(notDeleted).length,
    protocols: tables.protocols.length,
  }
}
