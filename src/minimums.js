// The warning about output actions still under their minimum, whatever the Action Score says.

/** Today's scheduled actions below their minimum. `today` comes from runOutput. */
export const belowMinimum = (today) => today.rows.filter((r) => r.min > 0 && r.done < r.min)

export const MINIMUM_WARN = 180 // minutes before the day ends

/**
 * What to show at home, or null when every minimum is met. It turns urgent when the day is nearly over or
 * Power is about to fall. `cast` comes from forecast, so "the day ends" is the sleep time it uses.
 */
export function minimumAlert(today, cast) {
  const rows = belowMinimum(today)
  if (!rows.length || !cast || cast.asleep) return null
  const left = cast.sleepM - cast.nowM
  const falls = (cast.conditions[0] || cast.conditions[1]) && cast.window?.kind === 'down'
  const reason = cast.past ? 'late' : left <= MINIMUM_WARN ? 'ending' : falls ? 'power' : null
  return { rows, urgent: reason !== null, reason, left: Math.max(0, left), power: falls ? { to: cast.window.to, at: cast.window.by } : null }
}
