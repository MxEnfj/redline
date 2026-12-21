// The small line on each log tile: the action's first scoring value, read from the engine's own numbers.
import { SCORING } from './engine.js'
import { signedNum } from './format.js'

const per = (mins) => (mins % 60 ? `${mins}min` : mins === 60 ? 'h' : `${mins / 60}h`)
const rate = (value, text) => ({ text, tone: value < 0 ? 'neg' : 'pos' })
const VARIABLE = { text: 'variable*', tone: 'mixed' }

const DEFAULTS = {
  sleep: () => VARIABLE,
  meal: () => VARIABLE,
  exercise: () => VARIABLE,
  nap: () => rate(SCORING.nap.step, `${signedNum(SCORING.nap.step)}/${per(SCORING.nap.every)}*`),
  work: () => rate(SCORING.work.perHour, `${signedNum(SCORING.work.perHour)}/h*`),
  journaling: () => rate(SCORING.journaling.boost, `${signedNum(SCORING.journaling.boost)}*`),
  distraction: () => rate(SCORING.distraction.step, `${signedNum(SCORING.distraction.step)}/${per(SCORING.distraction.every)}*`),
  coffee: () => rate(SCORING.coffee.first, `${signedNum(SCORING.coffee.first)}*`),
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
export const tileRate = (action) => (action.isDefault ? DEFAULTS[action.id]?.() ?? null : custom(action))
