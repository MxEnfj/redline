import { BASELINE } from '../engine'
import { shortDate } from '../format'
import Sheet from './Sheet'

/** Where the baseline comes from: which days count, and how many are still missing. */
export default function BaselineSheet({ result, onClose }) {
  const past = result.days.filter((d) => !d.current && d.avg !== null && d.end > result.since)
  const count = result.baselineDays
  const missing = Math.max(0, BASELINE.atLeast - count)
  const recent = past.slice(-BASELINE.days).reverse()
  return (
    <Sheet title={`Power baseline: ${Math.round(result.baseline)}`} onClose={onClose}>
      <div className="explain">
        <ul>
          <li>The average Power of your last {BASELINE.days} full days. It moves once a day, when you go to sleep.</li>
          {missing > 0 && <li>{count} of the first {BASELINE.atLeast} days logged. Until then each missing day counts as {BASELINE.start}, so it moves slowly at first.</li>}
          <li>A day only counts when the sleep before it was logged.</li>
        </ul>
      </div>
      {recent.length > 0 && (
        <ul className="base-days">
          {recent.map((d) => (
            <li key={d.wake} className={d.estimated ? 'muted' : ''}>
              <span>{shortDate(d.wake * 60000)}</span>
              <b>{d.estimated ? 'no sleep logged' : Math.round(d.avg)}</b>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
