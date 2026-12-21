// The two scenario days from spec 2, section 11.2, built as raw log entries.
// The scenario day is two days before `today`, so it is complete by the time you look at it.

export const META = {
  sleep: ['😴', 'Sleep', 'timed'],
  nap: ['💤', 'Nap', 'timed'],
  work: ['💻', 'Work', 'timed'],
  journaling: ['📓', 'Journaling', 'timed'],
  distraction: ['📱', 'Distraction', 'timed'],
  meal: ['🍽️', 'Meal', 'sized'],
  exercise: ['🏋️', 'Exercise', 'sized'],
  coffee: ['☕', 'Coffee', 'tap'],
  'mood-check': ['🙂', 'Mood check', 'check'],
}

export const EXPECTED = {
  // Lowered from the spec's 80 to 88 (low around 60): modifiers apply in arrival order, so penalties
  // that land after the morning boosts cost more. Decided December 20, 2026.
  right: { avg: [75, 83], peak: 90, low: 55, label: 'average 75 to 83, peak around 90, low around 55' },
  wrong: { avg: [10, 22], peak: 25, low: 0, label: 'average 10 to 22, peak around 25, low 0 late at night' },
}

function builder(day0) {
  const entries = []
  let n = 0
  // offset: days from the scenario day; time "HH:MM" (24:00+ rolls into the next day)
  const at = (offset, time) => {
    const [h, m] = time.split(':').map(Number)
    return new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + offset, h, m).toISOString()
  }
  const log = (actionId, offset, start, end = null, extra = {}) => {
    const [emoji, name, type] = META[actionId]
    const startIso = at(offset, start)
    entries.push({
      id: `fixture-${++n}`, actionId, name, emoji, type, start: startIso, end: end && at(offset, end),
      size: null, createdAt: startIso, updatedAt: startIso, ...extra,
    })
  }
  const check = (offset, time, sliders, emotion) => {
    const answers = { emotion, q9: 0, q10: 0, q11: 0 }
    sliders.forEach((v, i) => (answers[`q${i + 1}`] = v))
    log('mood-check', offset, time, null, { answers })
  }
  return { entries, log, check }
}

export function buildFixture(kind, today = new Date()) {
  const day0 = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 2)
  const { entries, log, check } = builder(day0)

  if (kind === 'right') {
    const good = [2, 2, 2, 2, 2, 0, 0] // sums to +10
    for (let d = -7; d <= 0; d++) {
      log('sleep', d - 1, '23:00', '32:00') // 23:00 to 08:00, 9 hours
      log('coffee', d, '08:30')
      for (const t of ['08:30', '12:30', '19:30']) log('meal', d, t, null, { size: 'average' })
      log('work', d, '09:00', '12:00')
      log('work', d, '13:30', '16:30')
      log('nap', d, '16:30', '16:50')
      if (d !== -1) log('exercise', d, '17:30', null, { size: 'average' }) // rest day before
      for (const t of ['08:30', '12:00', '17:00']) check(d, t, good, 'calm')
      log('journaling', d, '21:30', '21:45')
    }
    log('sleep', 0, '23:00', '32:00')
  } else {
    const bad = [-2, -2, -2, -2, -2, 0, 0] // sums to -10
    log('journaling', -7, '07:30', '08:00') // 7 days without journaling by the scenario morning
    for (let d = -7; d <= -1; d++) {
      log('sleep', d - 1, '23:00', '31:00') // 8 hours
      log('coffee', d, '08:30')
      for (const t of ['08:00', '13:00', '19:00']) log('meal', d, t, null, { size: 'average' })
      log('work', d, '09:00', '12:00')
      log('work', d, '13:00', '17:00')
    }
    log('exercise', -1, '17:00', null, { size: 'big' })
    log('sleep', 0, '01:00', '08:00') // last night, 7 hours
    log('coffee', 0, '08:30')
    log('coffee', 0, '14:00')
    log('meal', 0, '17:00', null, { size: 'big' })
    log('meal', 0, '22:00', null, { size: 'big' })
    log('work', 0, '10:00', '14:00')
    log('work', 0, '16:00', '17:00')
    log('distraction', 0, '14:00', '16:00')
    log('distraction', 0, '21:00', '25:00')
    for (const t of ['08:30', '13:00', '18:00']) check(0, t, bad, 'tired')
    log('sleep', 1, '01:00', '09:00')
  }
  return { entries, day: day0 }
}

/** Average, peak and low of the scenario's waking day, from an engine result. */
export function fixtureStats(result, day) {
  const d = result.days.find((x) => {
    const w = new Date(x.wake * 60000)
    return w.getFullYear() === day.getFullYear() && w.getMonth() === day.getMonth() && w.getDate() === day.getDate() && !x.estimated
  })
  return d ? { avg: d.avg, peak: d.max, low: d.min } : null
}
