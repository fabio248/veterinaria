'use client'

import { useId, type ReactNode, type RefObject } from 'react'

import { useFocusTrap } from '@/hooks/useFocusTrap'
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
   * Element focused after the dialog closes, usually the button that opened it. Without it focus
   * goes back to whatever was focused when it opened; pass it whenever there is a trigger, since
   * Safari doesn't focus a tapped button. Focus moves only after `close()`, once the page is no
   * longer inert.
   */
  returnFocusRef?: RefObject<HTMLElement | null>
  className?: string
}

/**
 * Modal dialog on the native <dialog>, mounted only while `open`. `useFocusTrap` opens it with
 * showModal (inert page) and moves focus in, keeps Tab inside it, closes it on Escape (only the
 * innermost popup, when nested) and on close returns focus to the trigger. Use it for
 * confirmations instead of window.confirm.
 */
export function Dialog({
  open,
  ...props
}: DialogProps) {
  // A separate component so the dialog's focus setup runs on mount and its cleanup on unmount.
  return open ? <OpenDialog {...props} /> : null
}

function OpenDialog({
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
}: Omit<DialogProps, 'open'>) {
  const focusTrap = useFocusTrap<HTMLDialogElement>({ initialFocusRef, returnFocusRef, onEscape: onClose })
  const titleId = useId()
  const descriptionId = useId()

  return (
    <dialog
      {...focusTrap}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cx(styles.dialog, styles[`dialog--${size}`], styles[`dialog--${placement}`], className)}
      // Escape is handled by useFocusTrap; `cancel` still comes from other close requests (Android's
      // back gesture, Escape while focus is outside the dialog).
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
