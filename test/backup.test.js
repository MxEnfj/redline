import test from 'node:test'
import assert from 'node:assert/strict'
import { TABLES, describe, fileName, readFile, toFile } from '../src/backup.js'
import { buildFixture } from '../src/fixtures.js'
import { NOTIFY, blankModule, moduleSummary, readNotify } from '../src/notify.js'
import { defaultPlans } from '../src/output.js'
import { defaultProtocol } from '../src/protocols.js'
import { readSettings } from '../src/settings.js'

const AT = new Date(2026, 11, 27, 14, 35).toISOString()
const NOW = Date.parse(AT)
const full = () => {
  const { entries } = buildFixture('right', new Date(NOW))
  const note = { id: 'n1', actionId: 'note', type: 'note', name: 'Hi', emoji: '📝', title: 'Hi', text: '', start: entries[5].start, end: null, size: null, createdAt: AT, updatedAt: AT }
  return {
    entries: [...entries, note],
    actions: [{ id: 'coffee', emoji: '☕', name: 'Coffee', type: 'tap', isDefault: true, tuning: { first: 12 }, deletedAt: null }, { id: 'beer', emoji: '🍺', name: 'Beer', type: 'tap', isDefault: false, scoring: null, deletedAt: null }],
    effects: [{ id: 'ache', emoji: '🤕', name: 'Headache', value: -8, mins: null, startedBy: ['beer'], clearedBy: ['nap'], createdAt: AT, deletedAt: null }],
    planVersions: [{ id: 1, at: AT, plans: defaultPlans() }, { id: 2, at: AT, plans: [...defaultPlans(), { ...defaultPlans()[0], id: 'two', title: 'Two' }] }],
    planSwitches: [{ id: 1, at: AT, planId: 'freelance', mode: 'now', after: null }],
    protocols: [{ ...defaultProtocol(), createdAt: AT }],
    protocolInstances: [{ id: 3, protocolId: 'short-sleep-fix', activatedAt: AT, how: 'manual', fired: [], status: 'active', snoozeUntil: null, exitedAt: null, reason: null, rearmedAt: null }],
    settings: [{ key: 'dayEnd', value: 60 }, { key: 'notify', value: { ...NOTIFY, mode: 'custom' } }],
  }
}
const running = { id: 'run', actionId: 'work', type: 'timed', name: 'Work', emoji: '💻', start: AT, end: null, createdAt: AT, updatedAt: AT }

test('everything saved comes back the same', () => {
  const tables = full()
  const { tables: back, about } = readFile(JSON.stringify(toFile(tables, { at: AT })), NOW)
  assert.deepEqual(Object.keys(back).sort(), [...TABLES].sort())
  for (const t of TABLES) assert.deepEqual(back[t], tables[t], t)
  assert.deepEqual(
    [about.entries, about.notes, about.plans, about.actions, about.effects, about.protocols, about.running, about.savedAt, about.sandbox],
    [tables.entries.length, 1, 2, 1, 1, 1, 0, AT, false],
  )
})

test('running timers stay out of the file, and out of an older one', () => {
  const tables = full()
  tables.entries.push(running)
  const file = toFile(tables, { at: AT })
  assert.ok(!file.entries.some((e) => e.id === 'run'))
  assert.equal(file.contains.entries, tables.entries.length - 1)
  const { app, format, contains, effects, settings, ...old } = { ...file, entries: tables.entries }
  const { tables: back, about } = readFile(JSON.stringify(old), NOW)
  assert.equal(about.running, 1)
  assert.deepEqual([back.entries.length, back.effects, back.settings], [tables.entries.length - 1, [], []])
})

test('a wrong, damaged or newer file is refused with a reason', () => {
  const good = toFile(full(), { at: AT })
  const refused = (data, why) => assert.throws(() => readFile(typeof data === 'string' ? data : JSON.stringify(data), NOW), why)
  refused('not json', /isn't a Redline/)
  for (const v of ['null', '[]', '{}', '{"entries":[],"actions":[]}']) refused(v, /isn't a Redline/)
  refused({ ...good, app: 'other' }, /isn't a Redline/)
  refused({ ...good, format: 99 }, /newer version/)
  refused({ ...good, entries: [...good.entries, { ...good.entries[0], id: 'x', start: 'yesterday' }] }, /damaged: a log entry/)
  refused({ ...good, entries: [...good.entries, good.entries[0]] }, /twice/)
  refused({ ...good, planVersions: [{ id: 1, at: AT }] }, /damaged: a goal plan/)
  refused({ ...good, effects: [{ id: 'x' }] }, /damaged: an effect/)
})

test('an empty log can be saved and loaded', () => {
  const { about } = readFile(JSON.stringify(toFile({ ...full(), entries: [], protocolInstances: [] }, { at: AT })), NOW)
  assert.deepEqual([about.entries, about.from], [0, null])
  assert.equal(describe(full()).entries, full().entries.length)
})

test('the file name says what it is and when', () => {
  assert.equal(fileName(AT), 'redline-history-2026-12-27-1435.json')
  assert.equal(fileName(AT, true), 'redline-sandbox-2026-12-27-1435.json')
})

test('notification settings: defaults fill in what was never stored', () => {
  assert.equal(readSettings([]).notify.mode, 'none')
  const n = readNotify({ mode: 'custom', checkIn: { on: true } })
  assert.deepEqual([n.mode, n.checkIn, n.lowPower.below, n.modules], ['custom', { on: true, every: 120, reping: 10 }, 50, []])
})

test('a custom notification reads as one line', () => {
  const m = { ...blankModule(), protocolId: 'p' }
  assert.equal(moduleSummary(m, [{ id: 'p', title: 'Focus' }]), 'Once, from Focus')
  assert.equal(moduleSummary(m, []), 'Once, needs a protocol')
  assert.equal(moduleSummary({ ...m, frequency: 'every', every: 90, reping: 10 }, []), 'Every 1h 30m · again every 10m')
})
