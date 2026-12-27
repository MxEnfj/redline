import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  addNote, applyProtocolChanges, db, deleteEffect, endEntry, endSnooze, exportAll, forceExit, inSandbox, loadAll, loadSandbox, loadSandboxHistory, logAction, logOutput, saveCheck, saveEffect,
  saveSetting, setProtocolOn, setSandbox, snoozeInstance, startProtocol, switchPlan, undoLoad, wipeSandbox,
} from './db'
import { fileName } from './backup'
import { DEFAULT_K, clearSnapshots, ownKind, runEngine } from './engine'
import { buildFixture, fixtureStats } from './fixtures'
import { fakeHistory } from './fake'
import { FORECAST, forecast } from './forecast'
import { minuteLabel, shortDate, time } from './format'
import { buildHistory } from './history'
import { useNow, useTween } from './hooks'
import { minimumAlert } from './minimums'
import { runOutput } from './output'
import { activeViews, evaluateProtocols } from './protocols'
import { derive } from './scores'
import { readSettings } from './settings'
import { timeUse } from './timeuse'
import BaselineSheet from './components/BaselineSheet'
import DebugPanel from './components/DebugPanel'
import EditEntry from './components/EditEntry'
import EffectsSheet from './components/EffectsSheet'
import Gauge from './components/Gauge'
import History from './components/History'
import HistoryScreen from './components/HistoryScreen'
import { GearIcon, NoteIcon } from './components/Icons'
import LogSheet from './components/LogSheet'
import MinimumCard from './components/MinimumCard'
import MoodCheck from './components/MoodCheck'
import NoteSheet from './components/NoteSheet'
import OutputSheet from './components/OutputSheet'
import PowerMap from './components/PowerMap'
import PowerMapButton from './components/PowerMapButton'
import ProtocolCards from './components/ProtocolCard'
import ProtocolsScreen from './components/ProtocolsScreen'
import SettingsSheet from './components/SettingsSheet'
import { Screens, TabBar } from './components/Tabs'

const DEBUG_START = {
  open: false,
  overrides: Object.fromEntries(['livePower', 'avgPower', 'baseline', 'actionScore'].map((k) => [k, { on: false, value: 50 }])),
  travel: 0,
  K: DEFAULT_K,
  showTimers: false,
  sandbox: false,
  fixture: null,
  forecast: FORECAST,
  force: [null, null, null],
  weekday: null,
  tab: 0, // here so it survives entering and leaving the sandbox
  jump: null,
}
const DAY = 24 * 3600 * 1000

/** Debug settings live here, above the app, so switching to the sandbox can remount everything below. */
export default function Root() {
  const [debug, setDebug] = useState(DEBUG_START)
  const [epoch, setEpoch] = useState(0)
  return <App key={epoch} debug={debug} setDebug={setDebug} remount={() => setEpoch((e) => e + 1)} />
}

/** 0 until the loading screen starts to leave, then +1 on each fresh open (also after a minute in the background). */
function useIntro() {
  const [intro, setIntro] = useState(() => (!document.getElementById('splash') || window.splashLeaving ? 1 : 0))
  useEffect(() => {
    const go = () => setIntro((i) => Math.max(1, i))
    window.addEventListener('splash-leaving', go)
    let hiddenAt = 0
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt > 60000) setIntro((i) => i + 1)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('splash-leaving', go)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])
  return intro
}

function Header({ now, debug, onSettings }) {
  return (
    <header className="top">
      <span className="top-left">
        <button type="button" className="gear" aria-label="Settings" onClick={onSettings}><GearIcon /></button>
        {debug.sandbox && <b className="pill">Sandbox</b>}
        {debug.travel !== 0 && <b className="pill">Time travel</b>}
      </span>
      <img className="top-logo" src={`${import.meta.env.BASE_URL}logo-red.webp`} alt="Redline" width="768" height="647" />
      <time>{shortDate(now)} · {time(new Date(now).toISOString())}</time>
    </header>
  )
}

function App({ debug, setDebug, remount }) {
  const [logging, setLogging] = useState(false)
  const [producing, setProducing] = useState(false)
  const [checking, setChecking] = useState(false)
  const [editing, setEditing] = useState(null)
  const [showEffects, setShowEffects] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showBaseline, setShowBaseline] = useState(false)
  const [noting, setNoting] = useState(false)
  const [toast, setToast] = useState(null)
  const intro = useIntro()

  const allActions = useLiveQuery(() => db.actions.orderBy('order').toArray())
  const entries = useLiveQuery(() => db.entries.orderBy('start').reverse().toArray())
  const versions = useLiveQuery(() => db.planVersions.orderBy('id').toArray())
  const switches = useLiveQuery(() => db.planSwitches.orderBy('id').toArray())
  const protocols = useLiveQuery(() => db.protocols.orderBy('order').toArray())
  const instances = useLiveQuery(() => db.protocolInstances.toArray())
  const settingRows = useLiveQuery(() => db.settings.toArray())
  const settings = useMemo(() => readSettings(settingRows ?? []), [settingRows])
  const allEffects = useLiveQuery(() => db.effects.toArray())
  const beforeLoad = useLiveQuery(() => db.backups.get('before-load'))
  const ownFx = useMemo(() => allEffects?.filter((f) => !f.deletedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) ?? [], [allEffects])
  const actions = allActions?.filter((a) => !a.deletedAt)

  const now = useNow(60000)
  const engineNow = now + debug.travel
  const minute = Math.floor(engineNow / 60000)
  const result = useMemo(
    () => entries && allActions && allEffects && runEngine({ entries, actions: allActions, ownFx: allEffects, now: minute * 60000, K: debug.K }),
    [entries, allActions, allEffects, minute, debug.K],
  )

  const output = useMemo(
    () => entries && versions && switches && runOutput({ entries, versions, switches, now: minute * 60000, weekday: debug.weekday }),
    [entries, versions, switches, minute, debug.weekday],
  )

  const history = useMemo(
    () => (result && output && entries.length ? buildHistory({ result, output, now: minute * 60000 }) : null),
    [result, output],
  )
  const use = useMemo(() => (entries && debug.tab === 1 ? timeUse(entries, minute * 60000) : null), [entries, minute, debug.tab])
  const setTab = (tab) => setDebug((d) => (d.tab === tab ? d : { ...d, tab }))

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

  const engine = {
    livePower: Math.round(result?.livePower ?? 0),
    avgPower: Math.round(result?.avgPower ?? result?.livePower ?? 0),
    baseline: Math.round(result?.baseline ?? 50),
    actionScore: output?.today.score == null ? null : Math.round(output.today.score), // null: rest day
  }
  const o = debug.overrides
  const scores = Object.fromEntries(Object.entries(engine).map(([k, v]) => [k, o[k].on ? o[k].value : v]))
  const { potential, status } = derive(scores)
  // The debug menu's sleep time wins while it's changed; otherwise it's the one in Settings.
  const outlook = useMemo(
    () => (debug.forecast.sleepTime === FORECAST.sleepTime ? { ...debug.forecast, sleepTime: settings.dayEnd } : debug.forecast),
    [debug.forecast, settings.dayEnd],
  )
  const cast = useMemo(
    () => result && forecast({ result, baseline: scores.baseline, K: debug.K, config: outlook, force: debug.force }),
    [result, scores.baseline, debug.K, outlook, debug.force],
  )
  const minimums = output && cast ? minimumAlert(output.today, cast) : null
  const asleep = !!result?.asleep && !o.livePower.on

  // Protocols read what the app shows (overrides included) at the engine's minute.
  const actionsById = useMemo(
    () => allActions && output && new Map([...allActions, ...output.plans.flatMap((p) => p.actions), ...(output.today.plan?.actions ?? [])].map((a) => [a.id, a])),
    [allActions, output],
  )
  const effectKinds = (result?.effects ?? []).map((e) => e.kind).join()
  const pctx = useMemo(
    () => entries && output && result && actionsById && {
      now: minute * 60000, livePower: scores.livePower, avgPower: scores.avgPower, baseline: scores.baseline, actionScore: scores.actionScore,
      effects: new Set(effectKinds ? effectKinds.split(',') : []), entries, todayStart: output.today.start, plan: output.today.plan, actionsById,
      effectNames: new Map(ownFx.map((f) => [ownKind(f.id), f.name])),
    },
    [entries, output, result, actionsById, ownFx, minute, scores.livePower, scores.avgPower, scores.baseline, scores.actionScore, effectKinds],
  )
  const protocolState = useMemo(
    () => pctx && protocols && instances && evaluateProtocols({ protocols, instances, ctx: pctx }),
    [pctx, protocols, instances],
  )
  const activeProtocols = protocolState ? activeViews(protocolState.views) : []
  // Stores what the evaluation decided. The writes check themselves, so a second run on stale data is harmless.
  const applying = useRef(false)
  useEffect(() => {
    if (!protocolState?.changes.length || applying.current) return
    applying.current = true
    // Stamped when applied, so a log made earlier in the same minute stays before the activation.
    const at = protocolAt()
    applyProtocolChanges(protocolState.changes.map((c) => ({ ...c, at })))
      .catch(console.error)
      .finally(() => (applying.current = false))
  }, [protocolState])
  // The engine's time to the millisecond (Time travel included).
  function protocolAt() {
    return new Date(Date.now() + debug.travel).toISOString()
  }
  const runningIds = new Set(entries?.filter((e) => e.type === 'timed' && e.end === null && !e.voided).map((e) => e.actionId))
  const checkDue = entries && !entries.some((e) => e.type === 'check' && Date.now() - Date.parse(e.start) < DAY)
  // Recovery mode: a Sleep or Nap timer is running. Everything red turns cyan and logging waits.
  const recovery = !!entries?.some((e) => (e.actionId === 'sleep' || e.actionId === 'nap') && e.end === null)
  useEffect(() => {
    document.documentElement.classList.toggle('recovery', recovery)
  }, [recovery])

  const openDebug = () =>
    setDebug((d) => ({
      ...d,
      open: true,
      // Sliders that aren't overriding start from what the engine shows now.
      overrides: Object.fromEntries(Object.entries(d.overrides).map(([k, v]) => [k, v.on ? v : { ...v, value: engine[k] ?? 0 }])),
    }))

  const loadFixture = async (kind) => {
    const { entries: fixture, day } = buildFixture(kind)
    await loadSandbox(fixture)
    clearSnapshots()
    setDebug((d) => ({ ...d, sandbox: true, jump: null, fixture: { kind, day: day.getTime() } }))
    remount()
  }
  const loadFake = async (days) => {
    await loadSandboxHistory(fakeHistory(days))
    clearSnapshots()
    setDebug((d) => ({ ...d, sandbox: true, fixture: null, jump: null, travel: 0, tab: 1 }))
    remount()
  }
  const openSandbox = () => {
    setSandbox(true)
    clearSnapshots()
    setDebug((d) => ({ ...d, sandbox: true, fixture: null, jump: null }))
    remount()
  }
  const exitSandbox = () => {
    setSandbox(false)
    clearSnapshots()
    setDebug((d) => ({ ...d, sandbox: false, fixture: null, jump: null }))
    remount()
  }
  const wipe = async () => {
    await wipeSandbox()
    clearSnapshots()
    setDebug((d) => ({ ...d, fixture: null, jump: null }))
    remount()
  }
  const exportEntries = async () => {
    const data = await exportAll()
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const name = fileName(data.exportedAt, inSandbox())
    Object.assign(document.createElement('a'), { href: url, download: name }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60000) // a phone can take a while to pick it up
    return { name, entries: data.entries.length }
  }
  // Undo is offered here and, for later, in Settings.
  const putBack = async () => {
    await undoLoad()
    clearSnapshots()
  }
  const sandboxStats =
    debug.sandbox && debug.fixture && result ? { kind: debug.fixture.kind, day: debug.fixture.day, ...fixtureStats(result, new Date(debug.fixture.day)) } : null

  const toaster = (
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
  )

  return (
    <>
      <Screens tab={debug.tab} onTab={setTab}>
        <>
      <div className="scroll"><main className={debug.open ? 'debugging' : ''}>
        <Header now={engineNow} debug={debug} onSettings={() => setShowSettings(true)} />
        <div className="gauge-area">
          <Gauge
            {...scores}
            actionScore={scores.actionScore ?? 0}
            asleep={asleep}
            recovery={recovery}
            intro={result ? intro : 0}
            effects={result?.effects ?? []}
            timers={debug.showTimers ? result?.timers ?? [] : []}
            onLongPress={openDebug}
            onEffects={() => setShowEffects(true)}
          />
          <PowerMapButton marks={cast?.marks ?? 0} onOpen={() => cast && setShowMap(true)} />
        </div>

        <ul className="legend">
          <li><i className="swatch action" />Action Score</li>
          <li><i className="swatch unused" />Unused</li>
          <li><i className="swatch overwork" />Overwork</li>
          <li><button type="button" onClick={() => setShowBaseline(true)}><i className="swatch baseline" />Power baseline</button></li>
        </ul>

        <Columns scores={scores} potential={potential} intro={result ? intro : 0} />

        {activeProtocols.length > 0 ? (
          <ProtocolCards views={activeProtocols} ctx={pctx} onSnooze={(instance, hours, title) => record(() => snoozeInstance(instance, hours, protocolAt(), title))} />
        ) : !status.red && checkDue ? (
          <button type="button" className="status status-button" disabled={recovery} onClick={() => setChecking(true)}>
            Mood check <span className="muted">· none in the last 24 hours</span>
          </button>
        ) : (
          <p className={`status${status.red ? ' red' : ''}`}>{asleep ? 'Asleep' : status.text}</p>
        )}

        {minimums && !recovery && <MinimumCard alert={minimums} onOpen={() => setProducing(true)} />}

        {entries && <History entries={entries} mods={result?.byEntry} gains={output?.gains} onEdit={setEditing} onEnd={(e) => record(() => endEntry(e))} />}
      </main></div>

      {!debug.open && (
        <div className="bottom">
          {toaster}
          <div className="log-buttons">
            <button type="button" className="log-button" disabled={recovery} onClick={() => setLogging(true)}>Log power</button>
            <button type="button" className="log-button output" disabled={recovery} onClick={() => setProducing(true)}>Log output</button>
            <button type="button" className="log-button note" aria-label="Add note" disabled={recovery} onClick={() => setNoting(true)}><NoteIcon /></button>
          </div>
        </div>
      )}
        </>
        <div className="scroll">
          <div className={`history-screen${debug.open ? ' debugging' : ''}`}>
            <Header now={engineNow} debug={debug} onSettings={() => setShowSettings(true)} />
            {entries && result && output && <HistoryScreen history={history} use={use} now={engineNow} jump={debug.jump} />}
          </div>
        </div>
        <div className="scroll">
          <div className={`protocols-screen${debug.open ? ' debugging' : ''}`}>
            <Header now={engineNow} debug={debug} onSettings={() => setShowSettings(true)} />
            {protocolState && actions && (
              <ProtocolsScreen
                views={protocolState.views}
                actions={actions}
                plans={output.plans}
                plan={output.today.plan}
                ctx={pctx}
                onToggle={(p, on) => record(async () => {
                  await setProtocolOn(p.id, on, protocolAt())
                  return { message: `${p.title} ${on ? 'on' : 'off'}` }
                })}
                onStart={(p) => record(async () => {
                  await startProtocol(p.id, protocolAt())
                  return { message: `${p.title} started` }
                })}
              />
            )}
          </div>
        </div>
      </Screens>
      {debug.open && result && output && protocolState && (
        <div className="bottom over-tabs">
          {toaster}
          <DebugPanel
            result={result}
            cast={cast}
            output={output}
            protocols={{
              views: protocolState?.views ?? [],
              onForce: (p) => record(async () => { await startProtocol(p.id, protocolAt(), 'forced'); return { message: `${p.title} forced on` } }),
              onExit: (i) => forceExit(i.id, protocolAt()),
              onEndSnooze: (i) => endSnooze(i.id, protocolAt()),
            }}
            onOpenSandbox={openSandbox}
            onSwitchPlan={(options) => record(() => switchPlan(options))}
            engineNow={engineNow}
            debug={debug}
            setDebug={setDebug}
            onLoadFixture={loadFixture}
            onLoadFake={loadFake}
            onExitSandbox={exitSandbox}
            onWipeSandbox={wipe}
            onExport={exportEntries}
            sandboxStats={sandboxStats}
            onClose={() => setDebug((d) => ({ ...d, open: false }))}
          />
        </div>
      )}
      <TabBar tab={debug.tab} onTab={setTab} dot={activeProtocols.length > 0} />

      {logging && actions && (
        <LogSheet
          actions={actions}
          effects={ownFx}
          runningIds={runningIds}
          onClose={() => setLogging(false)}
          onCheck={() => {
            setLogging(false)
            setChecking(true)
          }}
          onLog={(action, size) => {
            setLogging(false)
            record(() => logAction(action, size))
          }}
        />
      )}
      {producing && output && (
        <OutputSheet
          output={output}
          runningIds={runningIds}
          onClose={() => setProducing(false)}
          onSwitch={(options) => record(() => switchPlan(options))}
          onLog={(action, quantity) => {
            setProducing(false)
            record(() => logOutput(action, output.today.plan.id, quantity))
          }}
        />
      )}
      {checking && (
        <MoodCheck
          onClose={() => setChecking(false)}
          onSave={(answers) => {
            setChecking(false)
            record(() => saveCheck(answers))
          }}
        />
      )}
      {showEffects && result && (
        <EffectsSheet effects={result.effects} timers={debug.showTimers ? result.timers : []} onClose={() => setShowEffects(false)} />
      )}
      {showMap && cast && (
        <PowerMap f={cast} windowMins={outlook.windowMins} sleepLabel={minuteLabel(outlook.sleepTime)} onClose={() => setShowMap(false)} />
      )}
      {noting && (
        <NoteSheet
          onClose={() => setNoting(false)}
          onSave={(note) => {
            setNoting(false)
            record(() => addNote(note))
          }}
        />
      )}
      {showBaseline && result && <BaselineSheet result={result} onClose={() => setShowBaseline(false)} />}
      {showSettings && entries && allActions && allEffects && versions && protocols && (
        <SettingsSheet
          settings={settings}
          data={{ entries, actions: allActions, effects: allEffects, planVersions: versions, protocols }}
          onChange={saveSetting}
          onSaveEffect={saveEffect}
          onDeleteEffect={deleteEffect}
          history={{
            before: beforeLoad,
            onSave: exportEntries,
            onLoad: async ({ tables, about }) => {
              await loadAll(tables)
              clearSnapshots()
              setShowSettings(false)
              setToast({ message: `History loaded: ${about.entries} entries`, undo: putBack })
            },
            onUndo: async () => {
              await putBack()
              setShowSettings(false)
              setToast({ message: 'Your earlier history is back' })
            },
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
      {editing && <EditEntry entry={editing} action={allActions?.find((a) => a.id === editing.actionId)} ownFx={ownFx} output={output} onClose={() => setEditing(null)} />}
    </>
  )
}

function Columns({ scores, potential, intro }) {
  const target = { actionScore: scores.actionScore ?? 0, avgPower: scores.avgPower, potential: potential ?? 0 }
  const rest = scores.actionScore === null
  const v = useTweenColumns(target, intro)
  const pct = Math.round(v.potential)
  return (
    <dl className="columns">
      <div><dt>Action Score</dt><dd>{rest ? '—' : Math.round(v.actionScore)}</dd></div>
      <div><dt>Avg Power</dt><dd>{Math.round(v.avgPower)}</dd></div>
      <div><dt>Potential</dt><dd className={!rest && pct > 100 ? 'red' : ''}>{rest ? '\u00a0' : potential === null ? '--' : `${pct}%`}</dd></div>
    </dl>
  )
}

const ZERO = { actionScore: 0, avgPower: 0, potential: 0 }
const useTweenColumns = (target, intro) => useTween(intro === 0 ? ZERO : target, 400, { restartKey: intro, from: ZERO, restartMs: 1100 })
