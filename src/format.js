const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n) => String(n).padStart(2, '0')

const SIZE_LABELS = { low: 'Low', small: 'Small', average: 'Average', big: 'Big' }
/** Exercise is Small / Average / Big, everything else Low / Average / Big. */
export const sizesFor = (actionId) =>
  (actionId === 'exercise' ? ['small', 'average', 'big'] : ['low', 'average', 'big']).map((id) => ({ id, label: SIZE_LABELS[id] }))
export const sizeLabel = (id) => SIZE_LABELS[id] ?? ''

/** "1h 40m", "40m" or "<1m", from minutes. */
export function span(mins) {
  if (mins < 1) return '<1m'
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`
}

/** "1:05 left", from minutes. */
export const minutesLeft = (mins) => `${Math.floor(mins / 60)}:${String(Math.max(0, Math.round(mins % 60))).padStart(2, '0')} left`

export function time(iso) {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "14:30", from an absolute minute. */
export const clock = (m) => time(m * 60000)

/** "02:00", from minutes after midnight. */
export const minuteLabel = (mins) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`

/** "+5" or "−5", with a real minus sign. */
export const signedNum = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0')

export function shortDate(value) {
  const d = new Date(value)
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** Local calendar day, e.g. "2026-12-20". */
export function dayKey(value) {
  const d = new Date(value)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function dayLabel(value, now = Date.now()) {
  const key = dayKey(value)
  const today = new Date(now)
  if (key === dayKey(today)) return 'Today'
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (key === dayKey(yesterday)) return 'Yesterday'
  const year = new Date(value).getFullYear()
  return shortDate(value) + (year === today.getFullYear() ? '' : ` ${year}`)
}

/** Counted between the minutes shown on screen, so "09:00 to 11:30" always reads 2h 30m. */
export function duration(startIso, endIso) {
  const minute = (iso) => Math.floor(Date.parse(iso) / 60000)
  const total = minute(endIso) - minute(startIso)
  if (total < 1) return '<1m'
  const h = Math.floor(total / 60)
  const m = total % 60
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ')
}

const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59

/** Live count up, HH:MM:SS, held at 99:59:59. */
export function countUp(startIso, now = Date.now()) {
  const s = Math.min(MAX_SECONDS, Math.max(0, Math.floor((now - Date.parse(startIso)) / 1000)))
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

/** ISO to the local value a datetime-local input expects. */
export function toInput(iso) {
  return iso ? `${dayKey(iso)}T${time(iso)}` : ''
}

/** Keeps the original seconds when the field wasn't changed. */
export function fromInput(value, originalIso) {
  if (!value) return null
  if (value === toInput(originalIso)) return originalIso
  return new Date(value).toISOString()
}

const isEmoji = (g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|^[0-9#*]\uFE0F?\u20E3$/u.test(g)

/** The first emoji in the text, or ''. */
export function firstEmoji(text) {
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (isEmoji(segment)) return segment
  }
  return ''
}

/** Returns an error message, or null when the times are valid. */
export function checkTimes({ type, start, end, wasRunning }, now = Date.now()) {
  if (!start) return 'Set a start time.'
  if (Date.parse(start) > now) return "Start can't be in the future."
  if (type !== 'timed') return null
  if (!end) return wasRunning ? null : 'Set an end time.'
  if (Date.parse(end) > now) return "End can't be in the future."
  if (Date.parse(end) <= Date.parse(start)) return 'End must be after start.'
  return null
}

/** "+17%", a gain in Action Score. Below 1 it keeps a decimal, so a small gain never reads as none. */
export const gainPct = (v) => `+${v > 0 && v < 0.5 ? v.toFixed(1) : Math.round(v)}%`
