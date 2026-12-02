'use client'

import { useDeferredValue, useRef, useState } from 'react'

import { Button, Card, EmptyState, Field, Icon, SearchInput } from '@/components/ui'
import { helpCopy, type HelpGate, type HelpSection } from '@/i18n/es/help'

import styles from './help.module.scss'
import { HelpSectionView } from './HelpSectionView'
import { plainTitle, searchHelp, searchTerms, stepAnchor } from './search'
import { useActiveSection } from './useActiveSection'
import { useScrolledPast } from './useScrolledPast'

const INDEX_ID = 'indice'

type JourneyItem = HelpGate & { label: string; text: string }

/**
 * The guide's reading view: a search and index (a sticky side column on wide screens with each
 * section's steps nested under it; at the top with sections only otherwise) and the sections, filtered by the search. Once the index scrolls out of view, a
 * small «Índice» button brings the reader back to it.
 */
export function HelpGuide({ sections, journey }: { sections: HelpSection[]; journey: JourneyItem[] }) {
  const [query, setQuery] = useState('')
  // Typing stays responsive while the (image-heavy) sections re-render.
  const searched = useDeferredValue(query).trim()
  const terms = searchTerms(searched)
  const searching = terms.length > 0
  const matches = searchHelp(sections, terms)
  const resultCount = matches.reduce((count, match) => count + match.steps.length + match.notes.length, 0)

  const [indexRef, indexScrolledPast] = useScrolledPast<HTMLElement>()
  const [sectionsRef, activeId] = useActiveSection(matches.map((match) => match.section.id))
  const searchRef = useRef<HTMLInputElement>(null)
  const indexTitleRef = useRef<HTMLHeadingElement>(null)

  function clearSearch() {
    setQuery('')
    searchRef.current?.focus()
  }

  function backToIndex() {
    indexTitleRef.current?.focus({ preventScroll: true })
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById(INDEX_ID)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <div className={styles['help']}>
      <div className={styles['help__layout']}>
        <aside id={INDEX_ID} ref={indexRef} aria-labelledby="help-index-title" className={styles['help__index']}>
          <h2 id="help-index-title" ref={indexTitleRef} tabIndex={-1} className={styles['help__index-title']}>
            {helpCopy.tocLabel}
          </h2>

          <div role="search">
            <Field label={helpCopy.search.label} hideLabel>
              <SearchInput
                ref={searchRef}
                size="md"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={clearSearch}
                clearLabel={helpCopy.search.clear}
                placeholder={helpCopy.search.placeholder}
              />
            </Field>
          </div>
          {/* Announces the result count; with no results the empty state below says it visibly. */}
          <p
            role="status"
            className={searching && resultCount > 0 ? styles['help__status'] : styles['help__visually-hidden']}
          >
            {searching
              ? resultCount > 0
                ? helpCopy.search.results(resultCount, matches.length)
                : helpCopy.search.noResultsTitle(searched)
              : ''}
          </p>

          {matches.length > 0 ? (
            <nav aria-label={helpCopy.tocLabel}>
              <ul className={styles['help__toc-list']}>
                {matches.map(({ section, steps, notes }) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      aria-current={section.id === activeId ? 'location' : undefined}
                      className={styles['help__toc-link']}
                    >
                      <span className={styles['help__toc-title']}>{section.title}</span>
                      {searching ? (
                        <span className={styles['help__toc-count']}>
                          {helpCopy.search.sectionCount(steps.length + notes.length)}
                        </span>
                      ) : null}
                    </a>
                    {steps.length > 0 ? (
                      <ul className={styles['help__toc-steps']}>
                        {steps.map(({ step, number }) => (
                          <li key={step.title}>
                            <a href={`#${stepAnchor(section.id, number)}`} className={styles['help__toc-step']}>
                              {plainTitle(step.title)}
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </aside>

        <div ref={sectionsRef} className={styles['help__main']}>
          {!searching && journey.length > 0 ? (
            <Card as="section" aria-labelledby="help-summary">
              <h2 id="help-summary" className={styles['help__summary-title']}>
                {helpCopy.summary.title}
              </h2>
              <ol className={styles['help__journey']}>
                {journey.map((item) => (
                  <li key={item.label} className={styles['help__journey-item']}>
                    <span className={styles['help__journey-label']}>{item.label}</span>
                    <span className={styles['help__journey-text']}>{item.text}</span>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}

          {!searching ? <p className={styles['help__meta']}>{helpCopy.screenshotsNote}</p> : null}

          {matches.length === 0 ? (
            <EmptyState
              icon="search"
              title={helpCopy.search.noResultsTitle(searched)}
              description={helpCopy.search.noResultsText}
              action={
                <Button variant="secondary" onClick={clearSearch}>
                  {helpCopy.search.clear}
                </Button>
              }
            />
          ) : (
            matches.map((match) => <HelpSectionView key={match.section.id} match={match} terms={terms} />)
          )}
        </div>
      </div>

      {indexScrolledPast ? (
        <button type="button" onClick={backToIndex} aria-label={helpCopy.backToIndexLabel} className={styles['help__back']}>
          <Icon name="arrow-up" />
          <span>{helpCopy.backToIndex}</span>
        </button>
      ) : null}
    </div>
  )
}
