// What the notification settings hold. Nothing sends notifications yet: Firefox on Android can't wake a
// web app on a timer. These are the choices a sender will read once there is one.

export const MODES = [
  ['none', 'None', 'No notifications.'],
  ['light', 'Light', 'Just the basics.'],
  ['aggressive', 'Aggressive', 'Actively keeps you accountable.'],
  ['custom', 'Custom', 'Pick exactly what you get.'],
]

/** Durations are minutes. */
export const NOTIFY = {
  mode: 'none',
  snoozeUntil: null, // ISO, Aggressive's snooze
  checkIn: { on: false, every: 120, reping: 10 },
  minimums: { on: false },
  lowPower: { on: false, below: 50 },
  modulesOn: false,
  modules: [], // { id, on, emoji, title, text, frequency: 'once' | 'every', every, reping: minutes or null, protocolId }
}

/** What's stored on top of the defaults, so a setting added later has a value. */
export const readNotify = (stored) => ({
  ...NOTIFY, ...stored,
  checkIn: { ...NOTIFY.checkIn, ...stored?.checkIn },
  minimums: { ...NOTIFY.minimums, ...stored?.minimums },
  lowPower: { ...NOTIFY.lowPower, ...stored?.lowPower },
})

/** Light's two notifications. */
export const LIGHT = [
  { emoji: '👋', title: 'Still there?', text: 'How are you doing right now?', when: 'Every 24h of inactivity. Never during sleep time, a sleep or nap timer, or any running timer.' },
  { emoji: '📊', title: 'Weekly review', text: 'Check out your weekly stats review.', when: 'Once a week. Opens the History tab.' },
]

/** How Aggressive is meant to behave. */
export const AGGRESSIVE = [
  ['Checks in', 'About every 2 hours, even during work timers. An ignored one comes back every 10 min.'],
  ['Suggests actions', "When it knows you're free: no work timer, no nap. Above all during a distraction timer."],
  ['“Get to work now”', 'When output minimums are unmet or a drop is coming in the next 2 hours.'],
  ['Stays quiet', 'During a sleep or nap timer.'],
]

export const blankModule = () => ({ on: true, emoji: '🔔', title: '', text: '', frequency: 'once', every: 120, reping: null, protocolId: null })

/** "every 2h", "every 45m" or "every 1h 30m". */
export const every = (mins) => {
  const h = Math.floor(mins / 60)
  return `every ${[h && `${h}h`, mins % 60 && `${mins % 60}m`].filter(Boolean).join(' ')}`
}

/** A module's one-line summary. `wired`: the protocols with a notification step. */
export function moduleSummary(m, wired) {
  const p = wired.find((x) => x.id === m.protocolId)
  const when = m.frequency === 'every' ? every(m.every) : p ? `once, from ${p.title}` : 'once, needs a protocol'
  const line = `${when}${m.reping ? ` · again ${every(m.reping)}` : ''}`
  return line[0].toUpperCase() + line.slice(1)
}
