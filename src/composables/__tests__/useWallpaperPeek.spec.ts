import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { HOLD_MS, isBlankTarget, peekArmed, useWallpaperPeek } from '../useWallpaperPeek'

const pointer = (type: string, target: EventTarget, init: Partial<PointerEvent> = {}) => {
  const event = new MouseEvent(type, { bubbles: true, clientX: init.clientX ?? 10, clientY: init.clientY ?? 10, button: 0 })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  Object.defineProperty(event, 'isPrimary', { value: true })
  target.dispatchEvent(event)
}

describe('wallpaper peek', () => {
  let scope: ReturnType<typeof effectScope>
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    scope?.stop()
    vi.useRealTimers()
  })

  const setup = (on = true) => {
    scope = effectScope()
    return scope.run(() => useWallpaperPeek(ref(on)))!
  }

  it('only counts the page itself as blank, not its controls', () => {
    const button = document.createElement('button')
    expect(isBlankTarget(document.body)).toBe(true)
    expect(isBlankTarget(button)).toBe(false)
    expect(isBlankTarget(null)).toBe(false)
  })

  it('shows the original after holding on a blank spot, and comes back on release', async () => {
    const { peeking } = setup()
    pointer('pointerdown', document.body)
    expect(peekArmed.value).toBe(true)
    vi.advanceTimersByTime(HOLD_MS - 50)
    expect(peeking.value).toBe(false)
    vi.advanceTimersByTime(100)
    expect(peeking.value).toBe(true)
    await nextTick()
    expect(document.documentElement.classList.contains('is-wallpaper-peek')).toBe(true)
    pointer('pointerup', document.body)
    expect(peeking.value).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(peekArmed.value).toBe(false)
  })

  it('does nothing when the pointer moves away, or when turned off', () => {
    const { peeking } = setup()
    pointer('pointerdown', document.body)
    pointer('pointermove', document.body, { clientX: 40, clientY: 40 })
    vi.advanceTimersByTime(HOLD_MS * 2)
    expect(peeking.value).toBe(false)
    scope.stop()
    const off = setup(false)
    pointer('pointerdown', document.body)
    vi.advanceTimersByTime(HOLD_MS * 2)
    expect(off.peeking.value).toBe(false)
  })
})
