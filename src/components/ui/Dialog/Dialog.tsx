'use client'

import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { cx } from '../cx'
import { IconButton } from '../IconButton/IconButton'
import styles from './dialog.module.scss'

type DialogProps = {
  open: boolean
  /** Called on Escape, the close button or a backdrop click (when `dismissible`). */
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** Buttons at the bottom; put the primary one last. */
  actions?: ReactNode
  /** `sm` 420px (confirmations, default) · `md` 560px (forms, summaries). */
  size?: 'sm' | 'md'
  /**
   * `center` (default): a card in the middle of the screen. `sheet`: docked to the bottom edge on
   * phones (menus, pickers, «Más»), centered like `center` from the tablet breakpoint.
   */
  placement?: 'center' | 'sheet'
  /** Close on backdrop click and show a close button. Off for confirmations that need an explicit choice. */
  dismissible?: boolean
  /**
   * Element focused when the dialog opens. By default the browser focuses the first focusable
   * element; for a destructive confirmation pass the safe choice («Cancelar»), so a stray
   * Enter can't confirm.
   */
  initialFocusRef?: RefObject<HTMLElement | null>
  /**
   * Element focused after the dialog closes, usually the button that opened it. Pass it whenever
   * there is one: Safari doesn't focus a tapped button, so the browser's own focus return lands
   * on <body>. Focus moves only after `close()`, once the page is no longer inert.
   */
  returnFocusRef?: RefObject<HTMLElement | null>
  className?: string
}

/**
 * Modal dialog on the native <dialog> (focus trap, Escape, inert background and focus return
 * come from the browser). Use it for confirmations instead of window.confirm.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  actions,
  size = 'sm',
  placement = 'center',
  dismissible = false,
  initialFocusRef,
  returnFocusRef,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      initialFocusRef?.current?.focus()
    }
    if (!open && dialog.open) {
      dialog.close()
      returnFocusRef?.current?.focus()
    }
  }, [open, initialFocusRef, returnFocusRef])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cx(styles.dialog, styles[`dialog--${size}`], styles[`dialog--${placement}`], className)}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose()
      }}
    >
      <div className={styles.dialog__content}>
        <div className={styles.dialog__header}>
          <h2 id={titleId} className={styles.dialog__title}>
            {title}
          </h2>
          {dismissible ? <IconButton icon="close" label={uiCopy.close} onClick={onClose} className={styles.dialog__close} /> : null}
        </div>
        {description ? (
          <div id={descriptionId} className={styles.dialog__description}>
            {description}
          </div>
        ) : null}
        {children}
        {actions ? <div className={styles.dialog__actions}>{actions}</div> : null}
      </div>
    </dialog>
  )
}
