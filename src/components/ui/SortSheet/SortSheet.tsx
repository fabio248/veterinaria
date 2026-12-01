'use client'

import { useId, useRef, useState, type KeyboardEvent } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { Choice, ChoiceGroup } from '../Choice/Choice'
import { cx } from '../cx'
import { Dialog } from '../Dialog/Dialog'
import { Icon } from '../Icon/Icon'
import { sortOptionLabel, type SortDirection, type SortField, type SortValue } from '../sort'
import styles from './sort-sheet.module.scss'

type SortSheetProps<K extends string> = {
  /** The sortable fields, in the order the table shows them. */
  fields: readonly SortField<K>[]
  /** Current sort (controlled): the same value the table's `SortableHeader`s use. */
  value: SortValue<K>
  onChange: (next: SortValue<K>) => void
  /** Hide the chip from the tablet breakpoint up, where the column headers sort instead. */
  phoneOnly?: boolean
  className?: string
}

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

/** Each field's default direction first («Nombre (A–Z)», then «Nombre (Z–A)»). */
function directionsFor(field: SortField): SortDirection[] {
  return field.defaultDirection === 'desc' ? ['desc', 'asc'] : ['asc', 'desc']
}

/**
 * Sorting on phones: one «Orden: Nombre (A–Z)» chip that opens a bottom sheet «Ordenar por» with
 * one radio per field and direction. Tapping an option applies it and closes the sheet, returning
 * focus to the chip; arrow keys move through the options (applying each) without closing, and
 * Enter, Escape or «Cerrar» close it. Controlled, with the same value as `SortableHeader`.
 */
export function SortSheet<K extends string>({ fields, value, onChange, phoneOnly = false, className }: SortSheetProps<K>) {
  const [open, setOpen] = useState(false)
  const chipRef = useRef<HTMLButtonElement>(null)
  const checkedRef = useRef<HTMLInputElement>(null)
  // Set while an arrow key is down: arrow keys check the next radio without closing the sheet.
  const arrowKeyRef = useRef(false)
  const name = useId()

  const current = fields.find((field) => field.key === value.key) ?? fields[0]
  const currentLabel = current ? sortOptionLabel(current, current.key === value.key ? value.direction : 'asc') : ''

  // The Dialog returns focus to the chip (returnFocusRef) once it has really closed.
  const close = () => setOpen(false)

  const onOptionKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (ARROW_KEYS.has(event.key)) arrowKeyRef.current = true
    if (event.key === 'Enter') {
      event.preventDefault()
      close()
    }
  }

  // A click (tap, mouse or Space) closes, even on the option that is already checked (no change
  // event then). Arrow keys also dispatch a click when they check the next radio: that one stays.
  const onOptionClick = () => {
    if (!arrowKeyRef.current) close()
  }

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={cx(styles['sort-chip'], phoneOnly && styles['sort-chip--phone-only'], className)}
      >
        <Icon name="sort" size={16} />
        <span className={styles['sort-chip__prefix']}>{uiCopy.sort.chip}</span> {currentLabel}
      </button>

      <Dialog
        open={open}
        onClose={close}
        title={uiCopy.sort.sheetTitle}
        placement="sheet"
        dismissible
        initialFocusRef={checkedRef}
        returnFocusRef={chipRef}
      >
        <ChoiceGroup legend={uiCopy.sort.sheetTitle} legendHidden layout="column">
          {fields.flatMap((field) =>
            directionsFor(field).map((direction) => {
              const checked = field.key === value.key && direction === value.direction
              return (
                <Choice
                  key={`${field.key}-${direction}`}
                  ref={checked ? checkedRef : undefined}
                  type="radio"
                  appearance="row"
                  name={name}
                  value={`${field.key}-${direction}`}
                  label={sortOptionLabel(field, direction)}
                  checked={checked}
                  onKeyDown={onOptionKeyDown}
                  onKeyUp={() => {
                    arrowKeyRef.current = false
                  }}
                  onChange={() => onChange({ key: field.key, direction })}
                  onClick={onOptionClick}
                />
              )
            }),
          )}
        </ChoiceGroup>
      </Dialog>
    </>
  )
}
