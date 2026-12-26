// The fields for editing a default action's numbers (long press its tile). The numbers live in engine.js.
import { SCORING } from './engine.js'

// Kinds: score (points), mins, hours (stored in minutes), clock (minutes after midnight).
// A cost is typed without its minus, since phone number pads often have none.
const gain = (key, label) => ({ key, label, kind: 'score', sign: '+', min: 0, max: 60 })
const cost = (key, label) => ({ key, label, kind: 'score', sign: '−', min: 0, max: 60 })
const mins = (key, label, min = 1, max = 1440) => ({ key, label, kind: 'mins', min, max })
const hours = (key, label, min = 0.5, max = 72) => ({ key, label, kind: 'hours', min, max })
const clock = (key, label) => ({ key, label, kind: 'clock' })
const peak = (key, label) => ({ key, label, kind: 'score', min: 0, max: 100 })

/** Per action: groups of `{ title, hint, fields }`. */
export const TUNING = {
  meal: [
    { title: 'When hunger starts', hint: 'Counted from waking up or your last meal.', fields: [hours('hungryAfter', 'Hungry after')] },
    { title: 'No hunger between', hint: "In these hours hunger never starts on its own. A mood check that says you're hungry still counts. Set both to the same time to turn this off.", fields: [clock('quietFrom', 'From'), clock('quietTo', 'To')] },
    { title: 'What hunger costs', hint: '0 turns it off. Mild only comes from mood checks and custom actions.', fields: [cost('high', 'Hungry'), cost('mild', 'Mild')] },
    { title: 'Relief after eating while hungry', fields: [gain('relief', 'Power'), mins('reliefMins', 'For')] },
    { title: 'Full after an average meal', fields: [cost('average', 'Power'), mins('averageMins', 'For')] },
    { title: 'Full after a big meal', fields: [cost('big', 'Power'), mins('bigMins', 'For')] },
  ],
  coffee: [
    { title: 'First coffee of the day', fields: [gain('first', 'Power')] },
    { title: 'Later coffees', fields: [gain('later', 'Power')] },
    { title: 'How long it lasts', fields: [hours('mins', 'For')] },
    { title: 'Crash', fields: [cost('crash', 'Power'), hours('crashMins', 'For')] },
  ],
  sleep: [
    { title: 'Morning Power by hours slept', fields: [peak('h9', '9h or more'), peak('h85', '8h 30m'), peak('h8', '8h'), peak('h75', '7h 30m'), peak('h7', '7h'), peak('h65', '6h 30m'), peak('h6', '6h'), peak('under', 'Under 6h')] },
    { title: 'Sleep debt', hint: 'Every full 30 min under 8h adds a stack.', fields: [cost('debtStep', 'Per 2 stacks'), cost('debtMax', 'At most')] },
  ],
  nap: [
    { title: 'Boost', fields: [gain('step', 'Power'), mins('every', 'Per'), gain('max', 'At most')] },
    { title: 'How long it lasts', fields: [hours('mins', 'For')] },
  ],
  work: [
    { title: 'Fatigue per hour', fields: [cost('perHour', 'At first'), cost('latePerHour', 'Later')] },
    { title: 'When "later" begins', fields: [hours('freshMins', 'After')] },
    { title: 'Recovery per hour of rest', fields: [{ ...gain('recoverPerHour', 'Power'), min: 1 }] },
  ],
  journaling: [
    { title: 'Boost', fields: [gain('boost', 'Power'), hours('mins', 'For')] },
    { title: 'Mental load', hint: 'For every full day without journaling.', fields: [cost('loadPerDay', 'Per day'), cost('loadMax', 'At most')] },
  ],
  distraction: [
    { title: 'When it starts to cost', fields: [mins('startsAt', 'After')] },
    { title: 'What it costs', fields: [cost('step', 'Power'), mins('every', 'Every'), cost('max', 'At most')] },
  ],
  exercise: [
    { title: 'Small', fields: [gain('small', 'Power'), mins('smallMins', 'For'), gain('smallMax', 'Stacks to')] },
    { title: 'Average', fields: [gain('average', 'Power'), hours('averageMins', 'For')] },
    { title: 'Sore after an average one', fields: [cost('averageSore', 'Power'), hours('averageSoreMins', 'For')] },
    { title: 'Big', fields: [gain('big', 'Power'), hours('bigMins', 'For')] },
    { title: 'Sore after a big one', hint: 'Starts 8h after the boost ends.', fields: [cost('bigSore1', 'Day 1'), cost('bigSore2', 'Day 2'), cost('bigSore3', 'Day 3')] },
  ],
  'mood-check': [
    { title: 'How long an answer counts', fields: [hours('mins', 'For')] },
    { title: 'Feeling tired, sad or mad', fields: [cost('emotion', 'Power')] },
  ],
}

const pad = (n) => String(n).padStart(2, '0')
/** A stored number as its field shows it. */
export const toField = (f, v) => (f.kind === 'hours' ? String(Math.round((v / 60) * 100) / 100) : f.kind === 'clock' ? `${pad(Math.floor(v / 60))}:${pad(v % 60)}` : String(Math.abs(v)))

/** A field back to the number to store, kept in range, or null when it isn't a number. */
export function fromField(f, text) {
  if (f.kind === 'clock') {
    const [h, m] = text.split(':').map(Number)
    return text && Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
  }
  const typed = Number(String(text).replace(',', '.'))
  const n = f.sign === '−' ? Math.abs(typed) : typed
  if (String(text).trim() === '' || !Number.isFinite(n)) return null
  const v = Math.min(f.max, Math.max(f.min, n))
  if (f.kind === 'hours') return Math.round(v * 60)
  return f.sign === '−' && v ? -Math.round(v) : Math.round(v)
}

/** What to store for an action: only the numbers that differ from the shipped ones, or null for none. */
export function changesFrom(id, values) {
  const out = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== SCORING[id][k]))
  return Object.keys(out).length ? out : null
}
