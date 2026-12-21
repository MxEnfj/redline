import { useLayoutEffect, useRef } from 'react'
import { ProtocolIcon } from './Icons'

const HomeIcon = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
    <mask id="speedo">
      <path d="M4.4 20A10.5 10.5 0 1 1 19.6 20Z" fill="#fff" />
      <path d="M12 14.2 16.6 7.4" stroke="#000" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="14.2" r="2.3" fill="#000" />
      <path d="M5 13.2h1.6M7.3 7.9l1.1 1.1M12 5.4V7M17.4 13.2H19" stroke="#000" strokeWidth="1.5" strokeLinecap="round" />
    </mask>
    <rect width="24" height="24" fill="currentColor" mask="url(#speedo)" />
  </svg>
)

const HistoryIcon = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
    <mask id="chart">
      <rect x="2" y="3" width="20" height="18" rx="4" fill="#fff" />
      <path d="M5.8 15.8 9.6 11l3.4 2.9 5.2-6.4" fill="none" stroke="#000" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </mask>
    <rect width="24" height="24" fill="currentColor" mask="url(#chart)" />
  </svg>
)

const ProtocolsIcon = () => <ProtocolIcon size={27} />

const TABS = [['Home', HomeIcon], ['History', HistoryIcon], ['Protocols', ProtocolsIcon]]

/** `dot`: a protocol is active, shown on the Protocols tab. */
export function TabBar({ tab, onTab, dot }) {
  return (
    <nav className="tab-bar" aria-label="Screens">
      {TABS.map(([name, Icon], i) => (
        <button type="button" key={name} aria-label={i === 2 && dot ? `${name}, active now` : name} aria-current={tab === i ? 'page' : undefined} onClick={() => onTab(i)}>
          <span className="tab-icon">
            <Icon />
            {i === 2 && dot && <i className="tab-dot" />}
          </span>
        </button>
      ))}
    </nav>
  )
}

const LOCK = 10 // px before a drag counts as a swipe

/**
 * The screens side by side, one in view. A sideways drag moves them with the finger and snaps on release.
 * Charts, sliders and text fields keep their own drags.
 */
export function Screens({ tab, onTab, children }) {
  const track = useRef(null)
  const drag = useRef(null)
  const swiped = useRef(false)
  const place = (i, dx = 0) => (track.current.style.transform = `translate3d(calc(${-100 * i}% + ${dx}px), 0, 0)`)
  useLayoutEffect(() => {
    place(tab)
  }, [tab])

  const end = (e, cancelled) => {
    const d = drag.current
    drag.current = null
    if (!d?.on) return
    track.current.classList.remove('dragging')
    const dx = e.clientX - d.x
    const speed = dx / Math.max(1, e.timeStamp - d.t) // px per ms
    const far = Math.abs(dx) > track.current.clientWidth * 0.3 || (Math.abs(speed) > 0.35 && Math.abs(dx) > 30)
    const next = !cancelled && far ? Math.min(children.length - 1, Math.max(0, tab - Math.sign(dx))) : tab
    place(next)
    onTab(next)
  }

  return (
    <div
      className="screens"
      onPointerDown={(e) => {
        swiped.current = false
        drag.current = null
        if (e.button !== 0 || !e.isPrimary || e.target.closest('.plot, input, select, textarea, .drag-handle')) return
        drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, on: false }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const dx = e.clientX - d.x
        const dy = e.clientY - d.y
        if (!d.on) {
          if (Math.abs(dy) > LOCK && Math.abs(dy) > Math.abs(dx)) return (drag.current = null)
          if (Math.abs(dx) < LOCK) return
          d.on = swiped.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          track.current.classList.add('dragging')
        }
        // Past the first or last screen it gives a little, then stops.
        const outward = (tab === 0 && dx > 0) || (tab === children.length - 1 && dx < 0)
        place(tab, outward ? dx / 5 : dx)
      }}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
      onClickCapture={(e) => {
        // Letting go over a button after a swipe isn't a tap.
        if (!swiped.current) return
        swiped.current = false
        e.stopPropagation()
        e.preventDefault()
      }}
    >
      <div className="track" ref={track}>
        {children.map((screen, i) => <div className="screen" key={i} inert={tab !== i}>{screen}</div>)}
      </div>
    </div>
  )
}
