'use client'

import { useEffect, useRef, useState } from 'react'

// Graphisual fork of bd3f621 (each change is marked "(Graphisual fork)"; no constant changed):
// `onChange` also hears what caused the change (`ChangeCause`).

/** Per-component theme override; omit it to follow the page (data-theme="dark" or class="dark"). */
export type Theme = 'light' | 'dark'

/**
 * (Graphisual fork) What caused a change, the second argument of `onChange`: UI SDK's own change
 * details when its control made the change (a key, a label click), else the kit's gesture and its
 * DOM event (`press` for a switch tapped or dragged, `track-press` and `drag` for the slider).
 */
export type ChangeCause = { reason: string; event?: Event }

// Mirrors a prop into local state so a component stays interactive on the
// canvas without a handler, yet still follows the prop when it changes.
export function useSyncedState<T>(value: T, onChange?: (value: T, cause?: ChangeCause) => void) {
  const [state, setState] = useState(value)
  useEffect(() => setState(value), [value])
  const update = (next: T, cause?: ChangeCause /* (Graphisual fork) */) => {
    setState(next)
    onChange?.(next, cause)
  }
  return [state, update] as const
}

export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF]'

// Tracks an element's border-box size (0 × 0 until mounted).
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setSize({ width: el.offsetWidth, height: el.offsetHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}
