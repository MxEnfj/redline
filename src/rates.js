// The small line on each log tile: the action's first scoring value, read from the numbers the engine uses.
import { scoringOf } from './engine.js'
import { signedNum } from './format.js'

const per = (mins) => (mins % 60 ? `${mins}min` : mins === 60 ? 'h' : `${mins / 60}h`)
const rate = (value, text) => ({ text, tone: value < 0 ? 'neg' : 'pos' })
const VARIABLE = { text: 'variable*', tone: 'mixed' }

const DEFAULTS = {
  sleep: () => VARIABLE,
  meal: () => VARIABLE,
  exercise: () => VARIABLE,
  nap: (t) => rate(t.step, `${signedNum(t.step)}/${per(t.every)}*`),
  work: (t) => rate(t.perHour, `${signedNum(t.perHour)}/h*`),
  journaling: (t) => rate(t.boost, `${signedNum(t.boost)}*`),
  distraction: (t) => rate(t.step, `${signedNum(t.step)}/${per(t.every)}*`),
  coffee: (t) => rate(t.first, `${signedNum(t.first)}*`),
}

function custom({ type, scoring: sc }) {
  if (!sc?.enabled) return null
  // The star marks anything the single number doesn't tell: effects caused or cleared, stacking.
  const more = sc.causes || sc.clears?.length ? '*' : ''
  if (type === 'tap') {
    const v = Number(sc.tap?.score) || 0
    return v ? rate(v, `${signedNum(v)}${more || (sc.tap.maxStacks > 1 ? '*' : '')}`) : null
  }
  if (type === 'timed') {
    const v = Number(sc.timed?.score) || 0
    return v ? rate(v, `${signedNum(v)}/${per(Number(sc.timed.interval) || 1)}${more}`) : null
  }
  if (type === 'sized') return ['low', 'average', 'big'].some((k) => Number(sc.sized?.[k]?.score)) ? VARIABLE : null
  return null
}

/** `{ text, tone }` for a tile, or null when there is nothing to show. */
export const tileRate = (action) => (action.isDefault ? DEFAULTS[action.id]?.(scoringOf(action)) ?? null : custom(action))
