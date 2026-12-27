// Scoring engine. Replays the raw log one minute at a time; nothing is stored but the taps.
// Order of application: the day's own order. Sleep sets the peak at wake, then every timer, effect and
// body clock step bends it in the order it arrived, so the 2:00 step lands last.

export const MINUTE = 60000
export const DEFAULT_K = 40

/**
 * The numbers behind the default actions, as shipped. Each action can carry its own changes in `tuning`
 * (long press its tile); `tuningOf` puts the two together. The engine, the log sheet tiles and the "?"
 * pop-up all read the result. Durations are minutes.
 */
export const SCORING = {
  sleep: { h9: 85, h85: 75, h8: 65, h75: 55, h7: 50, h65: 45, h6: 40, under: 30, debtStep: -4, debtMax: -35 },
  coffee: { first: 10, later: 5, mins: 180, crash: -5, crashMins: 120 },
  nap: { step: 5, every: 10, max: 15, mins: 240 },
  journaling: { boost: 5, mins: 1440, loadPerDay: -1, loadMax: -15 },
  work: { perHour: -5, freshMins: 180, latePerHour: -10, recoverPerHour: 20 },
  distraction: { step: -5, every: 15, startsAt: 30, max: -30 },
  meal: {
    hungryAfter: 480, high: -10, mild: -5, quietFrom: 240, quietTo: 600, // no hunger from the clock between 04:00 and 10:00
    relief: 5, reliefMins: 60, average: -5, averageMins: 60, big: -10, bigMins: 120,
  },
  exercise: {
    small: 4, smallMins: 60, smallMax: 10, average: 15, averageMins: 480, averageSore: -10, averageSoreMins: 1440,
    big: 20, bigMins: 240, bigSore1: -30, bigSore2: -15, bigSore3: -5,
  },
  'mood-check': { mins: 180, emotion: -2 },
}
export const scoringOf = (action) => ({ ...SCORING[action.id], ...action.tuning })
/** Every default action's numbers, with the changes made to them. */
export const tuningOf = (actions) => {
  const tuned = new Map(actions.map((a) => [a.id, a.tuning]))
  return Object.fromEntries(Object.entries(SCORING).map(([id, base]) => [id, { ...base, ...tuned.get(id) }]))
}

// ---------- Pure rules ----------

const PEAKS = [[540, 'h9'], [510, 'h85'], [480, 'h8'], [450, 'h75'], [420, 'h7'], [390, 'h65'], [360, 'h6']]
export const peakFor = (sleepMins, t = SCORING.sleep) => t[(PEAKS.find(([d]) => sleepMins >= d) ?? [0, 'under'])[1]]

// However small its share gets, a score always moves Power by at least this much, short of 0 and 100.
const MIN_MOVE = 1

/** Buffs shrink near 100, debuffs near 0. */
export function bend(peak, E, K) {
  if (E > 0) return Math.min(100, peak + Math.max(MIN_MOVE, ((100 - peak) * E) / (E + K)))
  if (E < 0) return Math.max(0, peak - Math.max(MIN_MOVE, (peak * E) / (E - K)))
  return peak
}

const NIGHT = { 21: -5, 22: -20, 23: -40, 0: -60, 1: -80 }

export function clockOffset(m, wakeM) {
  const h = new Date(m * MINUTE).getHours()
  const awake = m - wakeM
  let offset = 0
  if (awake < 60) offset = -5
  if (h >= 15 && h < 17) offset = Math.min(offset, -5)
  // Night steps only after 10+ hours awake, so an early riser isn't hit in the morning.
  if (awake >= 600 && (h >= 21 || h < 12)) offset = Math.min(offset, NIGHT[h] ?? -100)
  return offset
}

export const stacksAfterSleep = (stacks, d) =>
  clampStacks(d < 480 ? stacks + Math.floor((480 - d) / 30) : stacks - Math.floor((d - 480) / 30))
const clampStacks = (s) => Math.min(20, Math.max(0, s))
export const sleepDebtValue = (stacks, t = SCORING.sleep) => Math.max(t.debtMax, t.debtStep * Math.floor(stacks / 2)) || 0
export const distractedValue = (counter, t = SCORING.distraction) =>
  counter < t.startsAt ? 0 : Math.max(t.max, t.step * (Math.floor((counter - t.startsAt) / t.every) + 1))
/** Where the distraction counter stops: the first point that gives the full penalty. */
export const distractionCap = (t = SCORING.distraction) => t.startsAt + (t.step ? t.every * Math.max(0, Math.ceil(t.max / t.step) - 1) : 0)
/** The hours when hunger never comes from the clock. The same time twice turns them off. */
const inQuietHours = (m, { quietFrom, quietTo }) => {
  if (quietFrom === quietTo) return false
  const at = minuteOfDay(m)
  return quietFrom < quietTo ? at >= quietFrom && at < quietTo : at >= quietFrom || at < quietTo
}

// ---------- Names shown in the app ----------

export const EFFECTS = {
  hungry: { emoji: '🍔', name: 'Hungry' },
  mental: { emoji: '🧠', name: 'Mental load', clears: 'Cleared by journaling' },
  distracted: { emoji: '📱', name: 'Distracted', clears: 'Fades faster with a nap or sleep' },
  workFatigue: { emoji: '💻', name: 'Work fatigue', clears: 'Nap or sleep 2x · distraction 3x slower' },
  sleepDebt: { emoji: '😴', name: 'Sleep debt', clears: 'Cleared by naps and longer nights' },
  upset: { emoji: '😟', name: 'Upset', clears: 'Cleared by a nap or journaling' },
  mad: { emoji: '😠', name: 'Mad', clears: 'Cleared by a nap or journaling' },
  sad: { emoji: '😢', name: 'Sad', clears: 'Cleared by a nap or journaling' },
  tired: { emoji: '🥱', name: 'Tired', clears: 'Cleared by a nap' },
}
const EMOTIONS = ['upset', 'mad', 'sad', 'tired']

/** The kind a custom effect goes by everywhere a shipped one says 'hungry' or 'mad'. */
export const ownKind = (id) => `fx:${id}`

/** What a custom action can cause or clear. */
export const CAUSE_OPTIONS = [
  ['hungry-mild', 'Hungry (mild)'], ['hungry-high', 'Hungry (high)'], ['upset', 'Upset'], ['mad', 'Mad'], ['sad', 'Sad'], ['tired', 'Tired'],
]
export const CLEAR_OPTIONS = [
  ['hungry', 'Hungry'], ['mental', 'Mental load'], ['distracted', 'Distracted'], ['workFatigue', 'Work fatigue'],
  ['sleepDebt', 'Sleep debt'], ['upset', 'Upset'], ['mad', 'Mad'], ['sad', 'Sad'], ['tired', 'Tired'],
]

// ---------- Usual sleep window, for nights with no sleep logged ----------

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const minuteOfDay = (m) => {
  const d = new Date(m * MINUTE)
  return d.getHours() * 60 + d.getMinutes()
}
const localMinute = (y, mo, d, h) => Math.floor(new Date(y, mo, d, h).getTime() / MINUTE)

function usualWindow(logged, beforeM) {
  const recent = logged.filter((z) => z.e !== null && z.e <= beforeM && z.e - z.s >= 180).slice(-7)
  if (!recent.length) return { fromNoon: 660, endOfDay: 480 } // 23:00 to 08:00
  return {
    fromNoon: Math.round(median(recent.map((z) => (minuteOfDay(z.s) + 720) % 1440))),
    endOfDay: Math.round(median(recent.map((z) => minuteOfDay(z.e)))),
  }
}

/**
 * Fills nights with no sleep logged using the usual window. The estimate starts after activity that ran
 * into the window and ends at the first thing logged after its midpoint (you were up to log it).
 * In the second half of tonight's window with nothing logged, opening the app counts as waking now.
 */
function estimateNights(logged, activity, firstM, nowM) {
  const nights = []
  const start = new Date(firstM * MINUTE)
  for (let day = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 2); ; day.setDate(day.getDate() + 1)) {
    const noon = localMinute(day.getFullYear(), day.getMonth(), day.getDate(), 12)
    const midnight = localMinute(day.getFullYear(), day.getMonth(), day.getDate() + 1, 0)
    const { fromNoon, endOfDay } = usualWindow(logged, noon)
    const wStart = noon + fromNoon
    const wEnd = Math.max(midnight + endOfDay, wStart + 60)
    if (wStart > nowM) break
    if (logged.some((z) => z.s < wEnd && (z.e ?? nowM + 1) > wStart)) continue
    const mid = (wStart + wEnd) / 2
    let s = wStart
    let e = wEnd
    for (const a of activity) {
      if (a.s < mid && a.end > s && a.end <= mid) s = a.end
      if (a.s >= mid && a.s < e) e = a.s
    }
    if (nowM < wEnd) {
      if (nowM < mid) continue
      e = Math.min(e, nowM)
    }
    if (e - s >= 30) nights.push({ s, e, estimated: true })
  }
  return nights
}

// ---------- Snapshots (memory only), keyed by everything logged before them ----------

const snapshots = new Map()
const SNAPSHOT_LIMIT = 60
export const clearSnapshots = () => snapshots.clear()
/** Finished days never change, so copies share them. */
const copyState = ({ days, ...st }) => ({ ...structuredClone(st), days: [...days] })

const fnv = (str, h = 2166136261) => {
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return h >>> 0
}

/**
 * The average of the last 28 full days. Until there are 7, each missing one counts as 50, so it moves
 * from the first day on without one odd day swinging it.
 */
export const BASELINE = { days: 28, atLeast: 7, start: 50 }
function baselineOf(days) {
  const last = days.slice(-BASELINE.days)
  const missing = Math.max(0, BASELINE.atLeast - last.length)
  return (last.reduce((s, d) => s + d.avg, 0) + missing * BASELINE.start) / (last.length + missing)
}

// ---------- The replay ----------

// The entry whose event is being applied, so every timer and effect knows what caused it.
let causingEntry = null

function newState(m, firstM, tune, own) {
  return {
    m, tune, own, sleeping: 0, napping: 0, working: 0, distracting: 0, customTimed: {},
    day: null, days: [], lastPower: null,
    stacks: 0, napRemoved: 0, coffees: 0, hungerClock: m, mentalRef: firstM,
    counter: 0, F: 0, workMins: 0,
    hungry: null, emotions: {}, ownOn: {},
    timers: [],
  }
}

const segValue = (seg, m) => (seg.fade ? Math.round(seg.value * (1 - (m - seg.from) / (seg.to - seg.from))) : seg.value)
const activeSeg = (t, m) => t.segs.find((seg) => seg.from <= m && m < seg.to)

function setTimer(st, timer, { stack = false, max = Infinity } = {}) {
  timer.entry ??= causingEntry
  if (!stack) st.timers = st.timers.filter((t) => t.group !== timer.group)
  st.timers.push(timer)
  if (stack) {
    const same = st.timers.filter((t) => t.group === timer.group)
    if (same.length > max) st.timers = st.timers.filter((t) => t !== same[0])
  }
}
const dropGroups = (st, ...groups) => (st.timers = st.timers.filter((t) => !groups.includes(t.group)))

function clearEffect(st, kind, m) {
  if (kind === 'hungry') {
    st.hungry = null
    st.hungerClock = m // like a meal, restarts the 8 hour clock
  }
  else if (kind === 'mental') st.mentalRef = m
  else if (kind === 'distracted') st.counter = 0
  else if (kind === 'workFatigue') { st.F = 0; st.workMins = 0 }
  else if (kind === 'sleepDebt') st.stacks = 0
  else if (EMOTIONS.includes(kind)) delete st.emotions[kind]
}

function causeEffect(st, cause, m) {
  if (!cause?.effect) return
  const until = m + Math.max(1, Number(cause.duration) || 180)
  if (cause.effect === 'hungry-high') st.hungry = { level: 'high', source: 'custom', until, at: m, entry: causingEntry }
  else if (cause.effect === 'hungry-mild') {
    if (st.hungry?.level !== 'high') st.hungry = { level: 'mild', source: 'custom', until, at: m, entry: causingEntry }
  } else st.emotions[cause.effect] = { value: -2, until, source: 'custom', at: m, entry: causingEntry }
}

/**
 * Custom effects: logging one of an effect's actions starts or clears it (timed ones when they end).
 * Each counts only between its creation and its deletion, so making one never rewrites older days.
 */
function applyOwn(st, actionId, m, entry = causingEntry) {
  for (const f of st.own) {
    if (m < f.from || (f.to !== null && m >= f.to)) continue
    if (f.clearedBy.includes(actionId)) delete st.ownOn[f.id]
    if (f.startedBy.includes(actionId)) st.ownOn[f.id] = { until: f.mins === null ? null : m + f.mins, at: m, entry }
  }
}

function applyCustomInstant(st, ev, m) {
  const { action, entry } = ev
  const sc = action.scoring
  const group = `custom:${action.id}`
  const base = { group, emoji: action.emoji, name: action.name }
  if (entry.type === 'tap') {
    const t = sc.tap ?? {}
    const max = Math.min(10, Math.max(1, Number(t.maxStacks) || 1))
    setTimer(st, { ...base, segs: [{ from: m, to: m + (Number(t.duration) || 0), value: Number(t.score) || 0 }] }, { stack: max > 1, max })
  } else if (entry.type === 'sized') {
    const t = sc.sized?.[entry.size] ?? {}
    setTimer(st, { ...base, segs: [{ from: m, to: m + (Number(t.duration) || 0), value: Number(t.score) || 0 }] })
  }
  causeEffect(st, sc.causes, m)
  for (const kind of sc.clears ?? []) clearEffect(st, kind, m)
}

function customTimedValue(sc, startM, m) {
  const t = sc.timed ?? {}
  const interval = Math.max(1, Number(t.interval) || 1)
  const score = Number(t.score) || 0
  const cap = Math.abs(Number(t.cap) || 0)
  const raw = score * Math.floor((m - startM) / interval)
  return Math.sign(raw) * Math.min(cap || Math.abs(raw), Math.abs(raw))
}

function applyCheck(st, a, m) {
  dropGroups(st, 'mood')
  for (const k of EMOTIONS) if (st.emotions[k]?.source === 'check') delete st.emotions[k]
  if (st.hungry?.source === 'check') st.hungry = null
  const sliders = [a.q1, a.q2, a.q3, a.q4, a.q5, a.q6 < 0 ? 0 : a.q6, a.q7]
  const { mins, emotion } = st.tune['mood-check']
  const until = m + mins
  const pooled = sliders.reduce((sum, v) => sum + (Number(v) || 0), 0) + (a.emotion === 'happy' ? 2 : 0)
  if (pooled) setTimer(st, { group: 'mood', emoji: '🙂', name: 'Mood', segs: [{ from: m, to: until, value: pooled }] })
  if (a.q6 < 0) st.emotions.upset = { value: a.q6, until, source: 'check', at: m, entry: causingEntry }
  if (['tired', 'sad', 'mad'].includes(a.emotion)) st.emotions[a.emotion] = { value: emotion, until, source: 'check', at: m, entry: causingEntry }
  if (st.hungry?.level !== 'high') {
    if (a.q9 === -1) st.hungry = { level: 'mild', source: 'check', until, at: m, entry: causingEntry }
    if (a.q9 === -2) st.hungry = { level: 'high', source: 'check', until, at: m, entry: causingEntry }
  }
}

function applyEvent(st, ev, m) {
  causingEntry = ev.entry?.id ?? null
  const id = ev.entry?.actionId
  switch (ev.kind) {
    case 'sleepStart':
      if (st.sleeping++ === 0) {
        st.sleepingSince = m
        if (st.day) {
          const { curve, sum, n, ...day } = st.day
          if (n) day.trace.push([m, st.lastPower, sum / n])
          st.days.push({ ...day, avg: n ? sum / n : null, n, end: m })
          st.day = null
        }
      }
      return
    case 'sleepEnd': {
      if (--st.sleeping > 0) return
      const d = ev.z.e - ev.z.s
      st.stacks = stacksAfterSleep(st.stacks, d)
      st.lastSleep = ev.z.id ?? null
      st.day = { wake: m, sleepMins: d, estimated: !!ev.z.estimated, peak: peakFor(d, st.tune.sleep), sum: 0, n: 0, max: null, min: null, curve: [], trace: [] }
      st.coffees = 0
      st.napRemoved = 0
      // A new day starts the hunger clock again, and last night's hunger doesn't carry over.
      st.hungerClock = m
      if (st.hungry?.source === 'time') st.hungry = null
      applyOwn(st, 'sleep', m, ev.z.id ?? null)
      return
    }
    case 'start':
      if (id === 'nap') st.napping++
      else if (id === 'work') {
        st.working++
        st.lastWork = ev.entry.id
      } else if (id === 'distraction') {
        st.distracting++
        st.lastDistraction = ev.entry.id
      } else if (ev.action?.scoring?.enabled) st.customTimed[ev.entry.id] = { action: ev.action, s: m }
      return
    case 'end': {
      const mins = m - ev.s
      if (id === 'nap') {
        st.napping--
        const { step, every, max, mins: lasts } = st.tune.nap
        const boost = Math.min(max, step * Math.floor(mins / every))
        if (boost) setTimer(st, { group: 'napped', emoji: '💤', name: 'Napped', segs: [{ from: m, to: m + lasts, value: boost }] })
        const removed = Math.min(Math.floor(mins / 20), 2 - st.napRemoved)
        if (removed > 0) {
          st.stacks = clampStacks(st.stacks - removed)
          st.napRemoved += removed
        }
        for (const k of EMOTIONS) delete st.emotions[k]
      } else if (id === 'work') st.working--
      else if (id === 'distraction') st.distracting--
      else if (id === 'journaling') {
        setTimer(st, { group: 'journaled', emoji: '📓', name: 'Journaled', segs: [{ from: m, to: m + st.tune.journaling.mins, value: st.tune.journaling.boost }] })
        st.mentalRef = m
        for (const k of ['upset', 'mad', 'sad']) delete st.emotions[k]
      } else if (st.customTimed[ev.entry.id]) {
        const { action, s } = st.customTimed[ev.entry.id]
        delete st.customTimed[ev.entry.id]
        const sc = action.scoring
        const value = customTimedValue(sc, s, m)
        const after = Math.max(0, Number(sc.timed?.afterMins) || 0)
        if (value && after) {
          setTimer(st, {
            group: `custom:${action.id}`, emoji: action.emoji, name: action.name,
            segs: [{ from: m, to: m + after, value, fade: sc.timed?.after === 'fade' }],
          })
        }
        causeEffect(st, sc.causes, m)
        for (const kind of sc.clears ?? []) clearEffect(st, kind, m)
      }
      applyOwn(st, id, m)
      return
    }
    case 'instant': {
      const { entry } = ev
      if (id === 'coffee') {
        const c = st.tune.coffee
        const value = ++st.coffees === 1 ? c.first : c.later
        setTimer(st, {
          group: 'coffee', emoji: '☕', name: 'Caffeinated',
          segs: [{ from: m, to: m + c.mins, value }, { from: m + c.mins, to: m + c.mins + c.crashMins, value: c.crash, name: 'Crash' }],
        })
      } else if (id === 'meal') {
        const t = st.tune.meal
        st.hungerClock = m
        if (st.hungry && (st.hungry.level === 'mild' || entry.size !== 'low')) {
          st.hungry = null
          setTimer(st, { group: 'relief', emoji: '🍽️', name: 'Relief', segs: [{ from: m, to: m + t.reliefMins, value: t.relief }] })
        }
        if (entry.size === 'average' || entry.size === 'big') {
          setTimer(st, { group: 'full', emoji: '🍽️', name: 'Full', segs: [{ from: m, to: m + t[`${entry.size}Mins`], value: t[entry.size] }] })
        }
      } else if (id === 'exercise') {
        const t = st.tune.exercise
        if (entry.size === 'small') {
          setTimer(st, { group: 'small', emoji: '💪', name: 'Pumped · small', segs: [{ from: m, to: m + t.smallMins, value: t.small }] }, { stack: true })
        } else {
          dropGroups(st, 'chain', 'small')
          const D = 1440
          const sore = m + t.bigMins + 480 // 8 hours of nothing in between
          const segs = entry.size === 'big'
            ? [
                { from: m, to: m + t.bigMins, value: t.big },
                { from: m + t.bigMins, to: sore, value: 0 },
                { from: sore, to: sore + D, value: t.bigSore1, name: 'Sore' },
                { from: sore + D, to: sore + 2 * D, value: t.bigSore2, name: 'Sore' },
                { from: sore + 2 * D, to: sore + 3 * D, value: t.bigSore3, name: 'Sore' },
              ]
            : [
                { from: m, to: m + t.averageMins, value: t.average },
                { from: m + t.averageMins, to: m + t.averageMins + t.averageSoreMins, value: t.averageSore, name: 'Sore' },
              ]
          setTimer(st, { group: 'chain', emoji: '🏋️', name: `Pumped · ${entry.size}`, segs })
        }
      } else if (entry.type === 'check') {
        applyCheck(st, entry.answers ?? {}, m)
      } else if (ev.action?.scoring?.enabled) {
        applyCustomInstant(st, ev, m)
      }
      applyOwn(st, id, m)
    }
  }
}

function tick(st, m) {
  for (const k of EMOTIONS) if (st.emotions[k] && st.emotions[k].until <= m) delete st.emotions[k]
  if (st.hungry?.until !== undefined && st.hungry.until <= m) st.hungry = null
  for (const f of st.own) {
    const on = st.ownOn[f.id]
    if (on && ((on.until !== null && on.until <= m) || (f.to !== null && f.to <= m))) delete st.ownOn[f.id]
  }
  st.timers = st.timers.filter((t) => t.segs.at(-1).to > m)
  const { meal, distraction, work } = st.tune
  if (st.hungry?.source === 'time' && inQuietHours(m, meal)) st.hungry = null
  if (!st.sleeping && st.day && st.hungry?.level !== 'high' && m - Math.max(st.hungerClock, st.day.wake) >= meal.hungryAfter && !inQuietHours(m, meal)) {
    st.hungry = { level: 'high', source: 'time', at: m }
  }

  const resting = st.sleeping > 0 || st.napping > 0
  if (st.distracting > 0) st.counter = Math.min(distractionCap(distraction), st.counter + 1)
  else st.counter = Math.max(0, st.counter - (resting ? 2.25 : 0.75))

  if (st.working > 0) {
    st.workMins++
    st.F += (st.workMins <= work.freshMins ? work.perHour : work.latePerHour) / 60
  } else {
    const rate = (work.recoverPerHour / 60) * (resting ? 2 : st.distracting > 0 ? 1 / 3 : 1)
    st.F = Math.min(0, st.F + rate)
    if (st.F === 0) st.workMins = 0
  }
  st.distractedSince = distractedValue(st.counter, distraction) ? st.distractedSince ?? m : null
  st.fatigueSince = Math.round(st.F) ? st.fatigueSince ?? m : null
}

/** Where the run of segments with the same sign as `seg` ends: when the number flips sign or goes blank. */
function signRunEnd(t, seg) {
  const sign = Math.sign(seg.value)
  let end = seg.to
  for (const next of t.segs.slice(t.segs.indexOf(seg) + 1)) {
    if (next.from !== end || Math.sign(next.value) !== sign) break
    end = next.to
  }
  return end
}

function timerParts(st, m) {
  const parts = []
  let small = 0
  for (const t of st.timers) {
    const seg = activeSeg(t, m)
    if (!seg) continue
    const value = segValue(seg, m)
    if (t.group === 'small') small += value
    parts.push({
      key: `${t.group}:${t.segs[0].from}`, group: t.group, emoji: t.emoji, name: seg.name ?? t.name, value,
      left: t.segs.at(-1).to - m, at: seg.from, entry: t.entry, signLeft: signRunEnd(t, seg) - m,
    })
  }
  const { smallMax } = st.tune.exercise
  if (small > smallMax) {
    // Small sets stack up to a limit; trim the newest so the shown values still add up.
    let over = small - smallMax
    for (const p of parts.filter((p) => p.group === 'small').reverse()) {
      const cut = Math.min(over, p.value)
      p.value -= cut
      over -= cut
    }
  }
  for (const [entryId, { action, s }] of Object.entries(st.customTimed)) {
    parts.push({ key: `custom-run:${entryId}`, group: `custom:${action.id}`, emoji: action.emoji, name: action.name, value: customTimedValue(action.scoring, s, m), left: null, running: true, at: s, entry: entryId })
  }
  return parts
}

function effectParts(st, m) {
  const parts = []
  const { meal, journaling, distraction, sleep, work } = st.tune
  // An effect tuned to 0 is off, so it isn't shown either.
  const add = (kind, value, extra) => value && parts.push({ key: kind, kind, ...EFFECTS[kind], value, ...extra })
  if (st.hungry) {
    const high = st.hungry.level === 'high'
    add('hungry', high ? meal.high : meal.mild, {
      clears: high ? 'Cleared by an average or big meal' : 'Cleared by any meal',
      left: st.hungry.until !== undefined ? st.hungry.until - m : null,
      state: st.hungry.until === undefined ? 'until eaten' : null,
      at: st.hungry.at,
      entry: st.hungry.entry,
    })
  }
  const days = Math.floor((m - st.mentalRef) / 1440)
  if (days > 0) add('mental', Math.max(journaling.loadMax, journaling.loadPerDay * days), { state: `day ${days}`, at: st.mentalRef + 1440 })
  const distracted = distractedValue(st.counter, distraction)
  if (distracted) {
    const left = st.distracting ? null : Math.ceil((st.counter - distraction.startsAt + 0.001) / (st.sleeping || st.napping ? 2.25 : 0.75))
    add('distracted', distracted, { left, state: st.distracting ? 'building' : null, counter: st.counter, at: st.distractedSince, entry: st.lastDistraction, running: st.distracting > 0 })
  }
  const F = Math.round(st.F)
  if (F) {
    const rate = (work.recoverPerHour / 60) * (st.sleeping || st.napping ? 2 : st.distracting ? 1 / 3 : 1)
    add('workFatigue', F, {
      state: st.working ? 'working' : 'recovering', F: st.F, at: st.fatigueSince, entry: st.lastWork,
      running: st.working > 0, left: st.working ? null : Math.ceil((-st.F - 0.5) / rate),
    })
  }
  const debt = sleepDebtValue(st.stacks, sleep)
  if (debt) add('sleepDebt', debt, { state: `${st.stacks} stacks`, at: st.day?.wake ?? m, entry: st.lastSleep, note: `${st.stacks} stacks` })
  for (const k of EMOTIONS) if (st.emotions[k]) add(k, st.emotions[k].value, { left: st.emotions[k].until - m, at: st.emotions[k].at, entry: st.emotions[k].entry })
  for (const f of st.own) {
    const on = st.ownOn[f.id]
    if (!on || !f.value) continue
    parts.push({
      key: ownKind(f.id), kind: ownKind(f.id), emoji: f.emoji, name: f.name, clears: f.clears, value: f.value,
      left: on.until === null ? null : on.until - m, state: on.until === null ? 'until cleared' : null, at: on.at, entry: on.entry,
    })
  }
  return parts
}

/** One step's effect on Power: the clock is subtracted straight, everything else bends. */
export const applyStep = (power, step, K) => (step.clock ? Math.min(100, Math.max(0, power + step.value)) : bend(power, step.value, K))
export const byArrival = (a, b) => a.at - b.at || a.i - b.i

function powerAt(st, m, K) {
  const timers = timerParts(st, m)
  const effects = effectParts(st, m)
  const clock = clockOffset(m, st.day.wake)
  if (clock !== st.clockValue || st.clockWake !== st.day.wake) {
    st.clockValue = clock
    st.clockSince = m
    st.clockWake = st.day.wake
  }
  // Everything active, in the order it arrived; ties go to timers and effects before the clock.
  const steps = [...timers, ...effects]
    .filter((p) => p.value)
    .map((p, i) => ({ ...p, i, at: p.at ?? m }))
  if (clock) steps.push({ key: 'clock', emoji: '🕒', name: 'Body clock', value: clock, at: st.clockSince, clock: true, i: Infinity })
  steps.sort(byArrival)
  let power = st.day.peak
  for (const step of steps) {
    step.before = power
    power = applyStep(power, step, K)
    step.after = power
  }
  const E = [...timers, ...effects].reduce((sum, p) => sum + p.value, 0)
  return { power, E, clock, steps, timers, effects }
}

/**
 * What each log entry is doing to Power right now: the summed number, how long it keeps that sign
 * (`left`, minutes), whether its timer is still running, and a note (sleep debt stacks).
 */
function entryModifiers(timers, effects, items) {
  const out = {}
  for (const p of [...timers, ...effects]) {
    if (!p.entry) continue
    const o = (out[p.entry] ??= { value: 0, left: null, running: false, note: null })
    o.value += p.value
    const left = p.signLeft ?? p.left
    if (left != null) o.left = Math.max(o.left ?? 0, left)
    if (p.running) o.running = true
    if (p.note) o.note = p.note
  }
  for (const x of items) {
    if (x.entry.type === 'timed' && x.e === null) (out[x.entry.id] ??= { value: null, left: null, running: true, note: null }).running = true
  }
  for (const o of Object.values(out)) if (o.running) o.left = null
  return out
}

/** One minute of the replay. Returns the scored Power, or null while asleep. */
function step(st, m, list, K) {
  if (list) for (const ev of list) applyEvent(st, ev, m)
  tick(st, m)
  return !st.sleeping && st.day ? powerAt(st, m, K) : null
}

/**
 * Carries a finished replay forward through minute `until`, without touching it. `events` maps a minute
 * to what happens then; with none, nothing new is logged. Returns the Power and
 * the steps behind it per minute, and the new state.
 */
export function simulate(from, { until, events = {}, K = DEFAULT_K }) {
  const st = structuredClone(from)
  const curve = []
  const steps = []
  for (let m = st.m; m <= until; m++) {
    const at = step(st, m, events[m], K)
    if (at) {
      curve.push([m, at.power])
      steps.push([m, at.steps])
    }
  }
  st.m = Math.max(st.m, until + 1)
  return { state: st, curve, steps }
}

/** Custom effects as the replay reads them: minutes, and what clears each in words. */
const ownEffects = (effects, actionMap) =>
  effects.map((f) => {
    const by = f.clearedBy.map((id) => actionMap.get(id)).filter((a) => a && !a.deletedAt).map((a) => `${a.emoji} ${a.name}`)
    return {
      id: f.id, emoji: f.emoji, name: f.name, value: f.value, mins: f.mins, startedBy: f.startedBy, clearedBy: f.clearedBy,
      from: Math.floor(Date.parse(f.createdAt) / MINUTE), to: f.deletedAt ? Math.floor(Date.parse(f.deletedAt) / MINUTE) : null,
      clears: by.length ? `Cleared by ${by.join(', ')}` : 'Runs out on its own',
    }
  })

/**
 * Runs the replay up to `now` (ms). `entries` are raw log entries, `actions` all actions (custom scoring),
 * `ownFx` the custom effects.
 * Returns everything the app shows: live Power, averages, baseline, timers, effects, today's curve.
 */
export function runEngine({ entries, actions, ownFx = [], now, K = DEFAULT_K }) {
  const nowM = Math.floor(now / MINUTE)
  const tune = tuningOf(actions)
  const actionMap = new Map(actions.map((a) => [a.id, a]))
  const own = ownEffects(ownFx, actionMap)
  const items = entries
    .map((entry) => {
      const s = Math.floor(Date.parse(entry.start) / MINUTE)
      let e = entry.end ? Math.floor(Date.parse(entry.end) / MINUTE) : null
      if (e !== null && e > nowM) e = null
      return { entry, s, e }
    })
    .filter((x) => x.s <= nowM)
    .sort((a, b) => a.s - b.s || (a.entry.start < b.entry.start ? -1 : a.entry.start > b.entry.start ? 1 : a.entry.id < b.entry.id ? -1 : 1))

  // Sleeps, logged and estimated
  const logged = items.filter((x) => x.entry.actionId === 'sleep').map((x) => ({ s: x.s, e: x.e, id: x.entry.id }))
  const activity = items
    .filter((x) => x.entry.actionId !== 'sleep')
    .map((x) => ({ s: x.s, end: x.entry.type === 'timed' ? x.e ?? nowM + 1 : x.s }))
  const firstM = items[0]?.s ?? nowM
  const sleeps = [...logged, ...estimateNights(logged, activity, firstM, nowM)].sort((a, b) => a.s - b.s)

  // Events per minute, in order: ends, wakes, instants, starts, sleeps
  const events = new Map()
  const add = (m, order, ev) => {
    if (!events.has(m)) events.set(m, [])
    events.get(m).push({ order, ...ev })
  }
  for (const z of sleeps) {
    add(z.s, 4, { kind: 'sleepStart', z })
    // Same-minute start and end: the start has to come first, or the timer never stops.
    if (z.e !== null) add(z.e, z.e === z.s ? 5 : 1, { kind: 'sleepEnd', z })
  }
  for (const x of items) {
    if (x.entry.actionId === 'sleep') continue
    const action = actionMap.get(x.entry.actionId)
    if (x.entry.type === 'timed') {
      add(x.s, 3, { kind: 'start', entry: x.entry, action })
      if (x.e !== null) add(x.e, x.e === x.s ? 3.5 : 0, { kind: 'end', entry: x.entry, action, s: x.s })
    } else add(x.s, 2, { kind: 'instant', entry: x.entry, action })
  }
  for (const list of events.values()) list.sort((a, b) => a.order - b.order)

  // Resume from the latest snapshot still valid for this log and these settings
  const config = fnv(JSON.stringify([K, tune, own, actions.filter((a) => a.scoring).map((a) => [a.id, a.scoring, a.emoji, a.name])]))
  const prefix = [2166136261]
  for (const x of items) prefix.push(fnv(`${x.entry.id}|${x.entry.updatedAt}|${x.entry.start}|${x.entry.end}`, prefix.at(-1)))
  const countBefore = (m) => {
    let lo = 0
    let hi = items.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (items[mid].s < m) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const keyAt = (m) => `${m}|${firstM}|${prefix[countBefore(m)]}|${config}|${sleeps.filter((z) => z.s < m).length}`
  const sleepStarts = sleeps.map((z) => z.s).filter((m) => m <= nowM)

  let st = null
  for (let i = sleepStarts.length - 1; i >= 0 && !st; i--) {
    const hit = snapshots.get(keyAt(sleepStarts[i]))
    if (hit) st = copyState(hit)
  }
  st ??= newState(sleeps[0]?.s ?? nowM, firstM, tune, own)

  let last = null
  for (let m = st.m; m <= nowM; m++) {
    const list = events.get(m)
    if (list) {
      if (list.some((ev) => ev.kind === 'sleepStart') && m < nowM) {
        st.m = m
        snapshots.set(keyAt(m), copyState(st))
        if (snapshots.size > SNAPSHOT_LIMIT) snapshots.delete(snapshots.keys().next().value)
      }
    }
    const scored = step(st, m, list, K)
    if (scored) {
      last = scored
      const d = st.day
      d.sum += last.power
      d.n++
      d.max = Math.max(d.max ?? 0, last.power)
      d.min = Math.min(d.min ?? 100, last.power)
      d.curve.push([m, Math.round(last.power)])
      // For the history charts: Power and the running average, every 5 minutes.
      if (m % 5 === 0 || d.n === 1 || m === nowM) d.trace.push([m, last.power, d.sum / d.n])
      st.lastPower = last.power
    }
  }
  st.m = nowM + 1

  const asleep = st.sleeping > 0 || !st.day
  const completed = st.days.filter((d) => !d.estimated && d.avg !== null)
  const lastDay = st.days.at(-1)
  const baselineDays = completed.slice(-28)
  // Each day's baseline as it stood that day: the 28 full days before it.
  const days = [...st.days, ...(st.day ? [{ ...st.day, avg: st.day.n ? st.day.sum / st.day.n : null, current: true }] : [])]
  const before = []
  const baselines = days.map((d) => {
    const value = baselineOf(before)
    if (!d.current && !d.estimated && d.avg !== null) before.push(d)
    return value
  })
  const now_ = asleep ? null : last
  const timers = now_?.timers ?? timerParts(st, nowM)
  const effects = now_?.effects ?? effectParts(st, nowM)

  return {
    asleep,
    livePower: st.lastPower === null ? null : Math.round(st.lastPower),
    avgPower: asleep ? (lastDay?.avg ?? null) : st.day.n ? st.day.sum / st.day.n : null,
    baseline: baselineOf(completed),
    baselineDays: baselineDays.length,
    estimated: !asleep && st.day.estimated,
    wake: st.day?.wake ?? null,
    breakdown: now_ && {
      peak: st.day.peak, E: now_.E, K, clock: now_.clock, power: now_.power, steps: now_.steps,
      sleepMins: st.day.sleepMins, estimated: st.day.estimated,
    },
    timers,
    effects,
    curve: st.day?.curve ?? [],
    days: days.map(({ curve, sum, ...d }, i) => ({ ...d, baseline: baselines[i] })),
    sleeps: sleeps.map((z) => ({ s: z.s, e: z.e, estimated: !!z.estimated })),
    byEntry: entryModifiers(timers, effects, items),
    since: firstM, // the first thing ever logged
    // Where the forecast picks up: the state after this minute, and the timers still open.
    nowM,
    resume: { ...st, days: [], day: st.day && { ...st.day, curve: [], trace: [] } },
    running: items.filter((x) => x.entry.type === 'timed' && x.e === null).map((x) => ({ entry: x.entry, action: actionMap.get(x.entry.actionId), s: x.s })),
    state: { stacks: st.stacks, counter: st.counter, F: st.F, napRemoved: st.napRemoved },
  }
}
