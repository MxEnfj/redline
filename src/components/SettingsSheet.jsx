import { useEffect, useState } from 'react'
import { minuteLabel } from '../format'
import Sheet from './Sheet'

export default function SettingsSheet({ settings, onChange, onExport, onClose }) {
  const [kept, setKept] = useState(null)
  useEffect(() => {
    navigator.storage?.persisted?.().then(setKept, () => {})
  }, [])
  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="form">
        <label className="setting">
          <span>
            Your day ends at
            <i className="muted">When you usually go to sleep. Used by the forecast and the minimum warnings.</i>
          </span>
          <input
            type="time" value={minuteLabel(settings.dayEnd)}
            onChange={(e) => {
              const [h, m] = e.target.value.split(':').map(Number)
              if (e.target.value && Number.isFinite(h) && Number.isFinite(m)) onChange('dayEnd', h * 60 + m)
            }}
          />
        </label>
        <div className="field">
          <span>Your log</span>
          <p className="muted small setting-text">
            It lives only on this phone.{' '}
            {kept === true && "The browser has agreed not to clear it when space runs low. Deleting the app's data or the browser still erases it."}
            {kept === false && 'The browser may clear it if the phone runs very low on space.'}
          </p>
          <button type="button" className="btn wide" onClick={onExport}>Save a copy of my log</button>
        </div>
      </div>
    </Sheet>
  )
}
