import { useEffect, useRef, useState } from 'react'

/** The current time, refreshed on every whole interval and when the app comes back into view. */
export function useNow(interval) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer
    const tick = () => {
      clearTimeout(timer)
      setNow(Date.now())
      timer = setTimeout(tick, interval - (Date.now() % interval) + 5)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [interval])
  return now
}

/** Eases every number in `target` to its new value (ease out). */
export function useTween(target, ms = 400) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  const key = JSON.stringify(target)

  useEffect(() => {
    const from = current.current
    const to = JSON.parse(key)
    if (JSON.stringify(from) === key) return
    const show = (v) => {
      current.current = v
      setShown(v)
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return show(to)
    const began = performance.now()
    let frame = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - began) / ms))
      if (p === 1) return show(to)
      const eased = 1 - (1 - p) ** 3
      show(Object.fromEntries(Object.keys(to).map((k) => [k, from[k] + (to[k] - from[k]) * eased])))
      frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [key, ms])

  return shown
}

/** Props that tell a long press from a tap. The tap is swallowed once the long press has fired. */
export function useLongPress(onLongPress, { ms = 500, onTap } = {}) {
  const press = useRef({})
  const cancel = () => clearTimeout(press.current.timer)
  useEffect(() => () => clearTimeout(press.current.timer), [])
  return {
    onPointerDown: (e) => {
      cancel()
      press.current = { x: e.clientX, y: e.clientY, fired: false }
      if (!onLongPress || e.button !== 0) return
      press.current.timer = setTimeout(() => {
        press.current.fired = true
        navigator.vibrate?.(15)
        onLongPress()
      }, ms)
    },
    onPointerMove: (e) => {
      if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) cancel()
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e) => e.preventDefault(),
    onClick: () => {
      if (press.current.fired) press.current.fired = false
      else onTap?.()
    },
  }
}
