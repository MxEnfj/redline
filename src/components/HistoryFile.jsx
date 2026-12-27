import { useEffect, useRef, useState } from 'react'
import { describe, readFile } from '../backup'
import { shortDate, time } from '../format'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const when = (at) => `${shortDate(at)}, ${time(at)}`

/** Save and load, inside Settings. `current`: the entries here now. */
export function HistoryFile({ current, before, onSave, onPicked, onUndo }) {
  const [kept, setKept] = useState(null)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState(null)
  const [undoing, setUndoing] = useState(false)
  const picker = useRef(null)
  useEffect(() => {
    navigator.storage?.persisted?.().then(setKept, () => {})
  }, [])

  const save = async () => {
    setError(null)
    try {
      setSaved(await onSave())
    } catch (e) {
      console.error(e)
      setError("Couldn't make the file. Try again.")
    }
  }
  const pick = async (e) => {
    const file = e.target.files[0]
    e.target.value = '' // so picking the same file again works
    if (!file) return
    setError(null)
    setSaved(null)
    try {
      onPicked(readFile(await file.text()))
    } catch (problem) {
      setError(problem.message)
    }
  }

  return (
    <div className="field">
      <span>Your history</span>
      <p className="muted small setting-text">
        It lives only on this device.{' '}
        {kept === true && "The browser has agreed not to clear it when space runs low. Deleting the app's data or the browser still erases it."}
        {kept === false && 'The browser may clear it if the device runs very low on space.'}
      </p>
      <div className="buttons hf-buttons">
        <button type="button" className="btn" onClick={save}>Save history</button>
        <button type="button" className="btn" onClick={() => picker.current.click()}>Load history</button>
      </div>
      {/* No file type filter: Android greys out .json files under some of them. */}
      <input ref={picker} type="file" hidden aria-label="History file" onChange={pick} />
      <p className="hint">One file with everything: log, notes, goal plans, actions, effects, protocols and settings. Running timers are left out.</p>
      {saved && (
        <p className="hf-note" role="status">
          Saved as <b>{saved.name}</b> with {plural(saved.entries, 'entry', 'entries')}. Look in your Downloads folder.
        </p>
      )}
      {error && <p className="error hf-note" role="alert">{error} Nothing was changed.</p>}
      {before && !undoing && <button type="button" className="btn plain small hf-undo" onClick={() => setUndoing(true)}>Undo the last load</button>}
      {before && undoing && (
        <div className="confirm hf-note" role="alert">
          <p>
            This puts back the {plural(before.tables.entries.length, 'entry', 'entries')} you had on {when(before.at)}, with their plans and settings.
            The {plural(current, 'entry', 'entries')} here now {current === 1 ? 'is' : 'are'} set aside, so you can switch back the same way.
          </p>
          <div className="buttons">
            <button type="button" className="btn" onClick={() => setUndoing(false)}>Keep</button>
            <button type="button" className="btn primary" onClick={onUndo}>Put back</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** What the picked file holds, before it replaces what's here. */
export function LoadPreview({ picked, current, onLoad, onCancel }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const { about } = picked
  const now = describe(current)
  const rows = [
    ['Entries', about.entries, now.entries], ['Notes among them', about.notes, now.notes], ['Goal plans', about.plans, now.plans],
    ['Custom actions', about.actions, now.actions], ['Custom effects', about.effects, now.effects], ['Protocols', about.protocols, now.protocols],
  ]
  return (
    <div className="form">
      <div>
        {about.savedAt && <p>Saved {when(about.savedAt)}.</p>}
        {about.from !== null && <p className="muted">Log from {shortDate(about.from)} to {shortDate(about.to)}.</p>}
      </div>
      <table className="hf-table">
        <thead><tr><td /><th>In the file</th><th>Here now</th></tr></thead>
        <tbody>{rows.map(([label, a, b]) => <tr key={label}><th>{label}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
      </table>
      {about.sandbox && <p className="error">This file holds test data from the sandbox, not a real log.</p>}
      {about.running > 0 && <p className="muted small">{plural(about.running, 'running timer')} in the file will be left out.</p>}
      <p>
        Loading replaces everything here with the file. It doesn't mix the two.{' '}
        <span className="muted">You can undo it afterwards in Settings.</span>
      </p>
      {failed && <p className="error" role="alert">Couldn't load it. Nothing was changed.</p>}
      <div className="buttons">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button
          type="button" className="btn primary" disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onLoad(picked)
            } catch (e) {
              console.error(e)
              setBusy(false)
              setFailed(true)
            }
          }}
        >
          Replace
        </button>
      </div>
    </div>
  )
}
