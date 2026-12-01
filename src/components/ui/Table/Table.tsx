import { useId, type ComponentProps, type ReactNode } from 'react'

import { cx } from '../cx'
import styles from './table.module.scss'

type TableProps = Omit<ComponentProps<'table'>, 'children'> & {
  children: ReactNode
  /** Visible or visually hidden caption: the table's accessible name. */
  caption?: ReactNode
  captionHidden?: boolean
  /** `md` (default) 12×16 cells · `compact` 6×10 cells with full borders (nested diff tables). */
  density?: 'md' | 'compact'
  /** Align cells to the top (multi-line content). */
  alignTop?: boolean
  /**
   * Below tablet width, show each row as a card of «label: value» lines instead of squeezing
   * the columns. Give each cell `data-label="<column name>"` (a cell without one becomes the
   * card's title line), and give rows `role="row"` and cells `role="cell"`: browsers drop table
   * semantics when a table's display changes, and explicit roles keep it readable as a table.
   */
  stackOnPhone?: boolean
}

/**
 * Data table in a horizontally scrollable, focusable wrapper (keyboard users can scroll it).
 * Write plain <thead>/<tbody>/<tr>/<th scope>/<td> inside; they are styled from here.
 */
export function Table({
  children,
  caption,
  captionHidden = false,
  density = 'md',
  alignTop = false,
  stackOnPhone = false,
  className,
  ...props
}: TableProps) {
  const captionId = useId()
  return (
    <div
      className={cx(styles['table-wrap'], density === 'compact' && styles['table-wrap--compact'])}
      tabIndex={0}
      role="region"
      aria-labelledby={caption ? captionId : undefined}
    >
      <table
        className={cx(
          styles.table,
          styles[`table--${density}`],
          alignTop && styles['table--top'],
          stackOnPhone && styles['table--stack'],
          className,
        )}
        role={stackOnPhone ? 'table' : undefined}
        {...props}
      >
        {caption ? (
          <caption id={captionId} className={cx(styles.table__caption, captionHidden && styles['table__caption--hidden'])}>
            {caption}
          </caption>
        ) : null}
        {children}
      </table>
    </div>
  )
}
