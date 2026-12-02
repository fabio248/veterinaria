'use client'

import { useCallback, type RefCallback } from 'react'

/** Movement (px) before a downward touch counts as a drag rather than a tap. */
const DRAG_SLOP = 8
/** Dragged this far (px, or this share of the sheet's height if smaller) closes on release. */
const CLOSE_DISTANCE = 120
const CLOSE_SHARE = 0.25
/** A flick this fast (px/ms) closes even if short. */
const CLOSE_VELOCITY = 0.5
const SETTLE_MS = 200

/**
 * Swipe down to dismiss a bottom sheet: put the returned ref on the sheet. The sheet follows the
 * finger through the `--sheet-drag` custom property (its CSS must use it in `transform`), and a
 * drag only starts while the sheet's own content is scrolled to the top, so scrolling inside it
 * still works. Buttons and the Escape key remain the accessible way to close.
 *
 * No effect: the setup is a ref callback (like useFocusTrap). Pass a stable `onClose`
 * (useCallback): a new one re-runs the setup, which would reset a drag in progress.
 */
export function useSwipeToClose<T extends HTMLElement = HTMLElement>({
  enabled,
  onClose,
}: {
  enabled: boolean
  onClose: () => void
}): RefCallback<T> {
  return useCallback<RefCallback<T>>(
    (sheet) => {
      if (!sheet || !enabled) return

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      let tracking = false
      let dragging = false
      let startX = 0
      let startY = 0
      let originY = 0
      let originTime = 0
      let offset = 0
      let settleTimer: number | undefined

      const setOffset = (value: string) => sheet.style.setProperty('--sheet-drag', value)
      const animate = (on: boolean) => {
        sheet.style.transition = on && !reducedMotion ? `transform ${SETTLE_MS}ms ease-out` : 'none'
      }

      const onTouchStart = (event: TouchEvent) => {
        if (event.touches.length !== 1) return
        const target = event.target as Element | null
        // Leave text areas and sliders to their own gestures.
        if (target?.closest('textarea, select, input[type="range"]')) return
        tracking = true
        dragging = false
        startX = event.touches[0].clientX
        startY = event.touches[0].clientY
      }

      const onTouchMove = (event: TouchEvent) => {
        if (!tracking) return
        const { clientX, clientY } = event.touches[0]
        if (!dragging) {
          const dy = clientY - startY
          if (dy < DRAG_SLOP) {
            if (dy < -DRAG_SLOP || Math.abs(clientX - startX) > DRAG_SLOP) tracking = false
            return
          }
          if (sheet.scrollTop > 0 || Math.abs(clientX - startX) > dy) {
            // Scrolling the content (or swiping sideways): not a dismiss. Re-anchor so a
            // pull that reaches the top mid-gesture starts the drag from there.
            startY = clientY
            startX = clientX
            return
          }
          dragging = true
          originY = clientY
          originTime = event.timeStamp
          animate(false)
        }
        // Stop the page (and iOS rubber-banding) from scrolling while the sheet follows the finger.
        event.preventDefault()
        offset = Math.max(0, clientY - originY)
        setOffset(`${offset}px`)
      }

      const onTouchEnd = (event: TouchEvent) => {
        tracking = false
        if (!dragging) return
        dragging = false
        const velocity = offset / Math.max(1, event.timeStamp - originTime)
        const threshold = Math.min(CLOSE_DISTANCE, sheet.offsetHeight * CLOSE_SHARE)
        const dismissed = offset > threshold || (velocity > CLOSE_VELOCITY && offset > DRAG_SLOP * 3)
        animate(true)
        if (event.type === 'touchend' && dismissed) {
          setOffset('100%')
          settleTimer = window.setTimeout(onClose, reducedMotion ? 0 : SETTLE_MS)
        } else {
          setOffset('0px')
        }
        offset = 0
      }

      sheet.addEventListener('touchstart', onTouchStart, { passive: true })
      sheet.addEventListener('touchmove', onTouchMove, { passive: false })
      sheet.addEventListener('touchend', onTouchEnd)
      sheet.addEventListener('touchcancel', onTouchEnd)
      return () => {
        window.clearTimeout(settleTimer)
        sheet.removeEventListener('touchstart', onTouchStart)
        sheet.removeEventListener('touchmove', onTouchMove)
        sheet.removeEventListener('touchend', onTouchEnd)
        sheet.removeEventListener('touchcancel', onTouchEnd)
        sheet.style.removeProperty('--sheet-drag')
        sheet.style.removeProperty('transition')
      }
    },
    [enabled, onClose],
  )
}
