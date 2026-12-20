import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, endEntry, logAction } from './db'
import { shortDate, time } from './format'
import { useNow } from './hooks'
import { derive, getScores } from './scores'
import EditEntry from './components/EditEntry'
import Gauge from './components/Gauge'
import History from './components/History'
import LogSheet from './components/LogSheet'
import TestPanel from './components/TestPanel'

function Header() {
  const now = useNow(60000)
  return (
    <header className="top">
      <svg className="wordmark" viewBox="0 0 561 67" role="img" aria-label="Redline"><use href="#wordmark" /></svg>
      <time>{shortDate(now)} · {time(now)}</time>
    </header>
  )
}

export default function App() {
  const [scores, setScores] = useState(getScores)
  const [testing, setTesting] = useState(false)
  const [logging, setLogging] = useState(false)
  const [editing, setEditing] = useState(null)
  const [toast, setToast] = useState(null)

  const actions = useLiveQuery(() => db.actions.orderBy('order').filter((a) => !a.deletedAt).toArray())
  const entries = useLiveQuery(() => db.entries.orderBy('start').reverse().toArray())

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  // Runs a log change, then offers to undo it.
  const record = async (change) => {
    try {
      setToast(await change())
    } catch (error) {
      console.error(error)
      setToast({ message: "Couldn't save that. Try again." })
    }
  }

  const { potential, status } = derive(scores)
  const runningIds = new Set(entries?.filter((e) => e.type === 'timed' && e.end === null).map((e) => e.actionId))

  return (
    <>
      <main className={testing ? 'testing' : ''}>
        <Header />
        <Gauge {...scores} onLongPress={() => setTesting(true)} />

        <ul className="legend">
          <li><i className="swatch action" />Action Score</li>
          <li><i className="swatch unused" />Unused</li>
          <li><i className="swatch overwork" />Overwork</li>
          <li><i className="swatch baseline" />Power baseline</li>
        </ul>

        <dl className="columns">
          <div><dt>Action Score</dt><dd>{scores.actionScore}</dd></div>
          <div><dt>Avg Power</dt><dd>{scores.avgPower}</dd></div>
          <div><dt>Potential</dt><dd className={potential > 100 ? 'red' : ''}>{potential === null ? '--' : `${potential}%`}</dd></div>
        </dl>

        <p className={`status${status.red ? ' red' : ''}`}>{status.text}</p>

        {entries && <History entries={entries} onEdit={setEditing} onEnd={(e) => record(() => endEntry(e))} />}
      </main>

      <div className="bottom">
        <div aria-live="polite">
          {toast && (
            <div className="toast">
              <span>{toast.message}</span>
              {toast.undo && (
                <button type="button" onClick={() => { toast.undo(); setToast(null) }}>Undo</button>
              )}
            </div>
          )}
        </div>
        {testing ? (
          <TestPanel scores={scores} onChange={setScores} onReset={() => setScores(getScores())} onClose={() => setTesting(false)} />
        ) : (
          <button type="button" className="log-button" onClick={() => setLogging(true)}>+ Log action</button>
        )}
      </div>

      {logging && actions && (
        <LogSheet
          actions={actions}
          runningIds={runningIds}
          onClose={() => setLogging(false)}
          onLog={(action, size) => {
            setLogging(false)
            record(() => logAction(action, size))
          }}
        />
      )}
      {editing && <EditEntry entry={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
