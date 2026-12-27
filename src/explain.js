// How each action is scored, in plain words, for the "?" pop-up.
import { CAUSE_OPTIONS, CLEAR_OPTIONS, distractionCap, scoringOf } from './engine.js'
import { gainPct, minuteLabel, signedNum, span } from './format.js'

const signed = (v) => (v > 0 ? `+${v}` : `${v}`)
const forMins = (m) => (m ? `for ${span(m)}` : 'for no time')

/** Nothing to say when the quiet hours are off. */
const quiet = (t) => (t.quietFrom === t.quietTo ? [] : [`Between ${minuteLabel(t.quietFrom)} and ${minuteLabel(t.quietTo)} hunger never starts on its own.`])

const DEFAULTS = {
  sleep: (t) => [
    ['While it runs', ["Power isn't scored. The gauge holds your last awake value, dimmed."]],
    ['Morning peak, from how long you slept', [
      `9h or more: ${t.h9} · 8h 30m: ${t.h85} · 8h: ${t.h8} · 7h 30m: ${t.h75}`, `7h: ${t.h7} · 6h 30m: ${t.h65} · 6h: ${t.h6} · under 6h: ${t.under}`,
    ]],
    ['Sleep debt', [
      'Under 8h adds a stack per full 30 min short. Over 8h removes one per full 30 min extra.',
      `${signedNum(t.debtStep)} Power per 2 stacks, at most ${signedNum(t.debtMax)}. Up to 20 stacks.`,
    ]],
    ['Also', ['Drains Distracted 3x faster and recovers Work fatigue 2x faster.', "Clears the evening's hunger: you wake up with a fresh hunger clock.", 'No sleep logged for a night: your usual window is assumed, and that day stays out of the baseline.']],
  ],
  nap: (t) => [
    ['When it ends', [
      `Napped: ${signedNum(t.step)} per full ${span(t.every)}, at most ${signedNum(t.max)}, for ${span(t.mins)}. A new nap replaces it.`,
      'Removes a sleep debt stack per full 20 min, at most 2 a day from naps.',
      'Clears Upset, Mad, Sad and Tired.',
    ]],
    ['While it runs', ['Drains Distracted 3x faster and recovers Work fatigue 2x faster.']],
  ],
  work: (t) => [
    ['Work fatigue', [
      `${signedNum(t.perHour)} per hour for the first ${span(t.freshMins)}, then ${signedNum(t.latePerHour)} per hour.`,
      `Recovers ${signedNum(t.recoverPerHour)} per hour once you stop: 2x faster during a nap or sleep, 3x slower during a distraction.`,
    ]],
  ],
  journaling: (t) => [
    ['When it ends (any length)', ['Clears Mental load, Upset, Mad and Sad.', `Journaled: ${signedNum(t.boost)} for ${span(t.mins)}.`]],
    ['Mental load', [`Every full day without journaling costs ${signedNum(t.loadPerDay)}, at most ${signedNum(t.loadMax)}.`]],
  ],
  distraction: (t) => [
    ['Distracted', [
      `Builds 1 point per minute, up to ${distractionCap(t)}.`,
      `Nothing for about the first ${span(t.startsAt)}, then ${signedNum(t.step)} and another ${signedNum(t.step)} every ${span(t.every)}, at most ${signedNum(t.max)}.`,
      `Once it ends, it fades: ${signedNum(t.step)} less every ${span(Math.round(t.every / 0.75))}. 3x faster during a nap or sleep.`,
    ]],
    ['Also', ['Slows Work fatigue recovery 3x while it runs.']],
  ],
  meal: (t) => [
    ['Hungry', [
      `${span(t.hungryAfter)} awake without eating brings strong Hungry (${signedNum(t.high)}). Waking up and every meal restart that clock.`,
      ...quiet(t),
      `Any meal clears mild Hungry (${signedNum(t.mild)}). Strong Hungry needs an Average or Big meal.`,
      `Clearing Hungry gives Relief: ${signedNum(t.relief)} for ${span(t.reliefMins)}.`,
    ]],
    ['Full', [`Low: nothing · Average: ${signedNum(t.average)} for ${span(t.averageMins)} · Big: ${signedNum(t.big)} for ${span(t.bigMins)}.`]],
  ],
  exercise: (t) => [
    ['Small', [`${signedNum(t.small)} for ${span(t.smallMins)} per set. Sets stack up to ${signedNum(t.smallMax)}.`]],
    ['Average', [`${signedNum(t.average)} for ${span(t.averageMins)}, then Sore ${signedNum(t.averageSore)} for ${span(t.averageSoreMins)}.`]],
    ['Big', [`${signedNum(t.big)} for ${span(t.bigMins)}, nothing for 8h, then Sore ${signedNum(t.bigSore1)}, ${signedNum(t.bigSore2)} and ${signedNum(t.bigSore3)}, a day each.`]],
    ['Also', ['An Average or Big workout replaces the previous one, Sore days included.']],
  ],
  coffee: (t) => [
    ['Caffeinated', [
      `First coffee of the day: ${signedNum(t.first)} for ${span(t.mins)}. Later ones: ${signedNum(t.later)} for ${span(t.mins)}.`,
      `Then a crash: ${signedNum(t.crash)} for ${span(t.crashMins)}.`,
      'A new coffee replaces the one before, crash included.',
    ]],
  ],
  'mood-check': (t) => [
    ['Mood', [`Your first 7 answers are added up (Happy adds +2) and count for ${span(t.mins)}.`]],
    ['Effects', [
      'Bad news answered negative: Upset at that value.',
      `Feeling Tired, Sad or Mad: that effect at ${signedNum(t.emotion)}.`,
      'Hunger at −1 or −2: mild or strong Hungry.',
      `All of them last ${span(t.mins)} unless cleared first.`,
    ]],
    ['Also', ['A new check replaces everything the previous one created.', 'The last two questions are data only.']],
  ],
}

const label = (options, id) => options.find(([k]) => k === id)?.[1] ?? id

function custom(action) {
  const sc = action.scoring
  if (!sc?.enabled) return [['No score of its own', ["Affects Power is off for this action."]]]
  const sections = []
  if (action.type === 'tap') {
    const t = sc.tap
    sections.push(['Each tap', [
      `${signed(t.score)} ${forMins(t.duration)}.`,
      t.maxStacks > 1 ? `Stacks up to ${t.maxStacks} times; a tap past that replaces the oldest.` : 'Not stackable: a new tap restarts it.',
    ]])
  } else if (action.type === 'sized') {
    sections.push(['By size', [
      ...['low', 'average', 'big'].map((k) => `${k[0].toUpperCase() + k.slice(1)}: ${signed(sc.sized[k].score)} ${forMins(sc.sized[k].duration)}`),
      'A new entry replaces the active one.',
    ]])
  } else if (action.type === 'timed') {
    const t = sc.timed
    sections.push(['While it runs', [`${signed(t.score)} every ${span(t.interval)}, up to ${t.cap}.`]])
    sections.push(['After it ends', [
      !t.afterMins ? 'Goes back to 0 straight away.'
        : t.after === 'fade' ? `Fades evenly back to 0 over ${span(t.afterMins)}.` : `Holds its value for ${span(t.afterMins)}, then 0.`,
    ]])
  }
  const also = []
  if (sc.causes) also.push(`Causes ${label(CAUSE_OPTIONS, sc.causes.effect)} for ${span(sc.causes.duration)}.`)
  if (sc.clears?.length) also.push(`Clears ${sc.clears.map((c) => label(CLEAR_OPTIONS, c)).join(', ')}${action.type === 'timed' ? ' when it ends' : ''}.`)
  if (action.type === 'timed') also.push('Counts as a break for Work fatigue.')
  if (also.length) sections.push(['Also', also])
  return sections
}

/** What an action does to the user's own effects. */
function ownSection(action, ownFx) {
  const lines = ownFx.flatMap((f) => [
    ...(f.startedBy.includes(action.id) ? [`Starts ${f.emoji} ${f.name}: ${signedNum(f.value)} ${f.mins === null ? 'until cleared' : `for ${span(f.mins)}`}.`] : []),
    ...(f.clearedBy.includes(action.id) ? [`Clears ${f.emoji} ${f.name}.`] : []),
  ])
  return lines.length ? [[action.type === 'timed' ? 'Your effects, when it ends' : 'Your effects', lines]] : []
}

/** Sections of [heading, lines] describing how `action` is scored. `ownFx`: the custom effects in use. */
export function explain(action, ownFx = []) {
  if (!action) return [['Unknown', ['This entry has no action to describe.']]]
  return [...(action.isDefault ? DEFAULTS[action.id]?.(scoringOf(action)) ?? [] : custom(action)), ...ownSection(action, ownFx)]
}

/** The same for an output entry. `row` is its action's line in that day's score, `gain` what the entry added. */
export function explainOutput(entry, row, gain) {
  if (gain?.voided) return [['Reset', ["You restarted that day under another plan, so this entry stays in the log but doesn't count."]]]
  if (!row) return [['Not counted', ["This action isn't part of that day's plan, or it was off that weekday."]]]
  const { action, weight, perStack, avg, max, done, mins } = row
  const timed = action.type === 'timed'
  const today = `${done} stack${done === 1 ? '' : 's'}${timed ? ` from ${mins ? span(mins) : '0m'}` : ''} that day.`
  return [
    ...(action.description ? [['About', [action.description]]] : []),
    ['Action Score', [
      `Weight: ${Math.round(weight)}% of the day's plan.`,
      `${gainPct(perStack)} per ${timed ? `full ${span(action.stackMins)}` : 'stack'}. ${avg} makes the full ${Math.round(weight)}%.`,
      `Counts up to ${max}, worth ${gainPct(max * perStack)}. More is logged but earns nothing.`,
    ]],
    ['So far', [today, ...(timed ? ['Sessions add up over the day. The one that completes a block shows its gain.'] : [])]],
  ]
}
