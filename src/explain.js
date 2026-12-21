// How each action is scored, in plain words, for the "?" pop-up.
import { CAUSE_OPTIONS, CLEAR_OPTIONS, SCORING } from './engine'
import { gainPct, signedNum, span } from './format'

const signed = (v) => (v > 0 ? `+${v}` : `${v}`)
const forMins = (m) => (m ? `for ${span(m)}` : 'for no time')

const { coffee, nap, journaling, work, distraction } = SCORING

const DEFAULTS = {
  sleep: [
    ['While it runs', ["Power isn't scored. The gauge holds your last awake value, dimmed."]],
    ['Morning peak, from how long you slept', ['9h or more: 85 · 8h 30m: 75 · 8h: 65 · 7h 30m: 55', '7h: 50 · 6h 30m: 45 · 6h: 40 · under 6h: 30']],
    ['Sleep debt', [
      'Under 8h adds a stack per full 30 min short. Over 8h removes one per full 30 min extra.',
      '−4 Power per 2 stacks, at most −35. Up to 20 stacks.',
    ]],
    ['Also', ['Drains Distracted 3x faster and recovers Work fatigue 2x faster.', 'No sleep logged for a night: your usual window is assumed, and that day stays out of the baseline.']],
  ],
  nap: [
    ['When it ends', [
      `Napped: ${signedNum(nap.step)} per full ${nap.every} min, at most ${signedNum(nap.max)}, for ${span(nap.mins)}. A new nap replaces it.`,
      'Removes a sleep debt stack per full 20 min, at most 2 a day from naps.',
      'Clears Upset, Mad, Sad and Tired.',
    ]],
    ['While it runs', ['Drains Distracted 3x faster and recovers Work fatigue 2x faster.']],
  ],
  work: [
    ['Work fatigue', [
      `${signedNum(work.perHour)} per hour for the first ${span(work.freshMins)}, then ${signedNum(work.latePerHour)} per hour.`,
      `Recovers ${signedNum(work.recoverPerHour)} per hour once you stop: 2x faster during a nap or sleep, 3x slower during a distraction.`,
    ]],
  ],
  journaling: [
    ['When it ends (any length)', ['Clears Mental load, Upset, Mad and Sad.', `Journaled: ${signedNum(journaling.boost)} for ${span(journaling.mins)}.`]],
    ['Mental load', ['Every full day without journaling costs −1, at most −15.']],
  ],
  distraction: [
    ['Distracted', [
      `Builds 1 point per minute, up to ${distraction.cap}.`,
      `Nothing for about the first ${distraction.startsAt} min, then ${signedNum(distraction.step)} at ${distraction.startsAt} and another ${signedNum(distraction.step)} every ${distraction.every} min, at most −${distraction.max}.`,
      'Once it ends, it fades: −5 less every 20 min. 3x faster during a nap or sleep.',
    ]],
    ['Also', ['Slows Work fatigue recovery 3x while it runs.']],
  ],
  meal: [
    ['Hungry', [
      'Any meal clears mild Hungry. Strong Hungry needs an Average or Big meal.',
      'Clearing Hungry gives Relief: +5 for 1h.',
      'Every meal restarts the 8h clock. 8h awake without eating brings strong Hungry (−10).',
    ]],
    ['Full', ['Low: nothing · Average: −5 for 1h · Big: −10 for 2h.']],
  ],
  exercise: [
    ['Small', ['+4 for 1h per set. Sets stack up to +10.']],
    ['Average', ['+15 for 8h, then Sore −10 for 24h.']],
    ['Big', ['+20 for 4h, nothing for 8h, then Sore −30, −15 and −5, a day each.']],
    ['Also', ['An Average or Big workout replaces the previous one, Sore days included.']],
  ],
  coffee: [
    ['Caffeinated', [
      `First coffee of the day: ${signedNum(coffee.first)} for ${span(coffee.mins)}. Later ones: ${signedNum(coffee.later)} for ${span(coffee.mins)}.`,
      `Then a crash: ${signedNum(coffee.crash)} for ${span(coffee.crashMins)}.`,
      'A new coffee replaces the one before, crash included.',
    ]],
  ],
  'mood-check': [
    ['Mood', ['Your first 7 answers are added up (Happy adds +2) and count for 3h.']],
    ['Effects', [
      'Bad news answered negative: Upset at that value.',
      'Feeling Tired, Sad or Mad: that effect at −2.',
      'Hunger at −1 or −2: mild or strong Hungry.',
      'All of them last 3h unless cleared first.',
    ]],
    ['Also', ['A new check replaces everything the previous one created.', 'The last two questions are data only.']],
  ],
}

const label = (options, id) => options.find(([k]) => k === id)?.[1] ?? id

function custom(action) {
  const sc = action.scoring
  if (!sc?.enabled) return [['Log only', ["Affects Power is off, so this action doesn't change your Power."]]]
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

/** Sections of [heading, lines] describing how `action` is scored. */
export function explain(action) {
  if (!action) return [['Unknown', ['This entry has no action to describe.']]]
  return action.isDefault ? DEFAULTS[action.id] ?? [] : custom(action)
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
