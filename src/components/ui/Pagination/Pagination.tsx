import { uiCopy } from '@/i18n/es/ui'

import { ButtonLink } from '../Button/Button'
import styles from './pagination.module.scss'

type PaginationProps = {
  page: number
  totalPages: number
  /** Href of a page number (keep the current filters in the query). */
  hrefFor: (page: number) => string
  label?: string
}

/** Previous / next links around «Página X de Y». Hidden when there is a single page. */
export function Pagination({ page, totalPages, hrefFor, label = uiCopy.pagination }: PaginationProps) {
  if (totalPages <= 1) return null
  return (
    <nav aria-label={label} className={styles.pagination}>
      {page > 1 ? (
        <ButtonLink href={hrefFor(page - 1)} variant="ghost" size="sm" iconStart="arrow-left" rel="prev">
          {uiCopy.previous}
        </ButtonLink>
      ) : (
        <span />
      )}
      <p className={styles.pagination__status} aria-current="page">
        {uiCopy.page(page, totalPages)}
      </p>
      {page < totalPages ? (
        <ButtonLink href={hrefFor(page + 1)} variant="ghost" size="sm" iconEnd="arrow-right" rel="next">
          {uiCopy.next}
        </ButtonLink>
      ) : (
        <span />
      )}
    </nav>
  )
}
