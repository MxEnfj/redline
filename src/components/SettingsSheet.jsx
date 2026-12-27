import { useState } from 'react'
import { newId } from '../db'
import { minuteLabel, signedNum, span } from '../format'
import { MODES } from '../notify'
import { hasNotifyStep } from '../protocols'
import EffectForm from './EffectForm'
import { HistoryFile, LoadPreview } from './HistoryFile'
import { ModuleForm, NotifySettings } from './NotifySettings'
import Sheet from './Sheet'

const TITLES = {
  main: () => 'Settings', effects: () => 'Custom effects', effect: (v) => (v.effect ? 'Edit effect' : 'New effect'),
  notify: () => 'Notifications', module: (v) => (v.module.id ? 'Edit notification' : 'New notification'), load: () => 'Load this history?',
}
const PARENT = { effects: 'main', effect: 'effects', notify: 'main', module: 'notify', load: 'main' }

function Row({ title, detail, onOpen }) {
  return (
    <button type="button" className="set-row" onClick={onOpen}>
      <span>{title}<i className="muted">{detail}</i></span>
      <span className="muted" aria-hidden="true">›</span>
    </button>
  )
}

/**
 * The gear. `data`: everything stored, as the app reads it ({ entries, actions, effects, ... } by table).
 * `history`: { before, onSave, onLoad, onUndo } for the file.
 */
export default function SettingsSheet({ settings, data, history, onChange, onSaveEffect, onDeleteEffect, onClose }) {
  const [view, setView] = useState({ name: 'main' })
  const go = (name, more) => setView({ name, ...more })
  const back = PARENT[view.name] && (() => go(PARENT[view.name]))
  const effects = data.effects.filter((f) => !f.deletedAt)
  const actions = data.actions.filter((a) => !a.deletedAt)
  const { notify } = settings
  const wired = data.protocols.filter(hasNotifyStep)

  return (
    <Sheet title={TITLES[view.name](view)} onBack={back} onClose={onClose} viewKey={view.name}>
      {view.name === 'main' && (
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
          <div className="set-rows">
            <Row title="Custom effects" detail={effects.length ? effects.map((f) => `${f.emoji} ${f.name}`).join(', ') : 'Your own status effects on Power'} onOpen={() => go('effects')} />
            <Row title="Notifications" detail={`${MODES.find(([id]) => id === notify.mode)?.[1] ?? 'None'} · not sending yet`} onOpen={() => go('notify')} />
          </div>
          <HistoryFile current={data.entries.length} before={history.before} onSave={history.onSave} onPicked={(picked) => go('load', { picked })} onUndo={history.onUndo} />
        </div>
      )}

      {view.name === 'load' && <LoadPreview picked={view.picked} current={data} onLoad={history.onLoad} onCancel={back} />}

      {view.name === 'effects' && (
        <div className="form">
          {effects.length ? (
            <ul className="p-list">
              {effects.map((f) => (
                <li key={f.id}>
                  <button type="button" className="p-open" onClick={() => go('effect', { effect: f })}>
                    <span className={`ring${f.value < 0 ? '' : ' silver'}`}>{f.emoji}</span>
                    <span className="p-text">
                      <b>{f.name}</b>
                      <span className="muted">{signedNum(f.value)} {f.mins === null ? 'until cleared' : `for ${span(f.mins)}`}{!f.startedBy.some((id) => actions.some((a) => a.id === id)) && ' · nothing starts it yet'}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Make a status effect like Hungry or Tired, with your own numbers. You choose which actions start it and which clear it.</p>
          )}
          <button type="button" className="btn dashed" onClick={() => go('effect')}>+ New effect</button>
        </div>
      )}

      {view.name === 'effect' && (
        <EffectForm
          effect={view.effect} actions={actions}
          onSave={async (effect) => { await onSaveEffect(effect); go('effects') }}
          onDelete={async () => { await onDeleteEffect(view.effect.id); go('effects') }}
        />
      )}

      {view.name === 'notify' && <NotifySettings notify={notify} wired={wired} onChange={(v) => onChange('notify', v)} onModule={(module) => go('module', { module })} />}

      {view.name === 'module' && (
        <ModuleForm
          module={view.module} wired={wired}
          onSave={async (m) => {
            const modules = m.id ? notify.modules.map((x) => (x.id === m.id ? m : x)) : [...notify.modules, { ...m, id: newId() }]
            await onChange('notify', { ...notify, modules })
            go('notify')
          }}
          onDelete={async () => {
            await onChange('notify', { ...notify, modules: notify.modules.filter((x) => x.id !== view.module.id) })
            go('notify')
          }}
        />
      )}
    </Sheet>
  )
}
