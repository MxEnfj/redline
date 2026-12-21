import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fitText } from '../history'

const HOLD_MS = 350

/** Width of an element in px, kept up to date. */
function useWidth(ref) {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const measure = () => setWidth(ref.current.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref])
  return width
}

/**
 * The scrolling part of a chart. It opens at the right end and stays there as new data comes in, until
 * scrolled away. Touch: drag scrolls, hold shows the crosshair. Mouse: drag scrolls, pointing shows it.
 *
 * `content(viewW)` gives the drawing's full width; `children({ width })` draws it. `onProbe` gets the x
 * under the finger and the full width, or null. `jump` is `{ x(width) }`: a new object scrolls there.
 */
export default function Plot({ label, height, content, onProbe, jump, children }) {
  const ref = useRef(null)
  const viewW = useWidth(ref)
  const width = Math.max(viewW, content(viewW))
  const stick = useRef(true)
  const probe = useRef(onProbe)
  probe.current = onProbe

  useLayoutEffect(() => {
    if (stick.current) ref.current.scrollLeft = width
  }, [width])
  useLayoutEffect(() => {
    if (jump && viewW) ref.current.scrollLeft = jump.x(width) - viewW / 2
  }, [jump])

  useEffect(() => {
    const el = ref.current
    const at = (clientX) => probe.current(Math.min(el.scrollWidth, Math.max(0, clientX - el.getBoundingClientRect().left + el.scrollLeft)), el.scrollWidth)
    let timer
    let touch = null
    const drop = () => {
      clearTimeout(timer)
      if (touch?.holding) probe.current(null)
      touch = null
    }
    const onTouchStart = (e) => {
      drop()
      probe.current(null)
      if (e.touches.length !== 1) return
      const { clientX, clientY } = e.touches[0]
      touch = { x: clientX, y: clientY, holding: false }
      timer = setTimeout(() => {
        touch.holding = true
        navigator.vibrate?.(10)
        at(touch.x)
      }, HOLD_MS)
    }
    const onTouchMove = (e) => {
      if (!touch) return
      const { clientX, clientY } = e.touches[0]
      if (touch.holding) {
        e.preventDefault() // the finger reads the chart now, it doesn't scroll it
        at(clientX)
      } else if (Math.hypot(clientX - touch.x, clientY - touch.y) > 8) drop()
    }

    let grab = null
    const onPointerDown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      grab = { x: e.clientX, left: el.scrollLeft, moved: false }
      el.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e) => {
      if (e.pointerType !== 'mouse') return
      if (grab && Math.abs(e.clientX - grab.x) > 4) grab.moved = true
      if (grab?.moved) {
        el.scrollLeft = grab.left - (e.clientX - grab.x)
        probe.current(null)
      } else at(e.clientX)
    }
    const release = () => (grab = null)
    const onPointerLeave = (e) => e.pointerType === 'mouse' && probe.current(null)
    const onScroll = () => (stick.current = el.scrollLeft + el.clientWidth > el.scrollWidth - 4)
    const noMenu = (e) => e.preventDefault()

    const listeners = [
      ['touchstart', onTouchStart, { passive: true }], ['touchmove', onTouchMove, { passive: false }], ['touchend', drop], ['touchcancel', drop],
      ['pointerdown', onPointerDown], ['pointermove', onPointerMove], ['pointerup', release], ['pointercancel', release], ['pointerleave', onPointerLeave],
      ['scroll', onScroll, { passive: true }], ['contextmenu', noMenu],
    ]
    for (const [type, fn, options] of listeners) el.addEventListener(type, fn, options)
    return () => {
      clearTimeout(timer)
      for (const [type, fn, options] of listeners) el.removeEventListener(type, fn, options)
    }
  }, [])

  return (
    <div className="plot" ref={ref} style={{ height }}>
      {viewW > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {children({ width, viewW })}
        </svg>
      )}
    </div>
  )
}

/** A vertical line with the plan's name on a small flag, for each `{ x, title }`, left to right. */
export function Flags({ flags, width, bottom }) {
  return flags.map(({ x, title }, i) => {
    const next = flags[i + 1]?.x ?? width
    const prev = flags[i - 1]?.x ?? 0
    // The name goes right of the line, or left when there's no room there.
    const right = next - x >= 60 || next - x >= x - prev
    const text = fitText(title, Math.min(96, (right ? next - x : x - prev) - 12))
    return (
      <g key={i} className="h-flag">
        <line x1={x} x2={x} y1="2" y2={bottom} />
        <path d={right ? `M${x} 2h7l-2 4 2 4h-7z` : `M${x} 2h-7l2 4 -2 4h7z`} />
        {text && <text x={right ? x + 10 : x - 10} y="6.5" textAnchor={right ? 'start' : 'end'}>{text}</text>}
      </g>
    )
  })
}
