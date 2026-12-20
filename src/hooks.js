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

/**
 * Eases every number in `target` to its new value (ease out). A new `restartKey` replays the move
 * from `from` over `restartMs`, for the opening animation.
 */
export function useTween(target, ms = 400, { restartKey, from, restartMs = ms } = {}) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  const lastRestart = useRef(restartKey)
  const key = JSON.stringify(target)

  useEffect(() => {
    const to = JSON.parse(key)
    let start = current.current
    let duration = ms
    if (restartKey !== lastRestart.current) {
      lastRestart.current = restartKey
      if (from) {
        start = { ...to, ...from }
        duration = restartMs
      }
    }
    if (JSON.stringify(start) === key) return
    const show = (v) => {
      current.current = v
      setShown(v)
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return show(to)
    const began = performance.now()
    let frame = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - began) / duration))
      if (p === 1) return show(to)
      const eased = 1 - (1 - p) ** 3
      show(Object.fromEntries(Object.keys(to).map((k) => [k, start[k] + (to[k] - start[k]) * eased])))
      frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [key, ms, restartKey])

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
