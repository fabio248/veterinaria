'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useCallback, useId, useRef, useState, type ReactNode } from 'react'

import { Alert, Button, ButtonLink, Icon, ListSkeleton } from '@/components/ui'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useElapsedFlag } from '@/hooks/useElapsedFlag'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { arrivalSearchCopy, recordSearchCopy } from '@/i18n/es/arrival'
import { hasFinePointer } from '@/lib/dom/focus-on-mount'
import { keepFocus } from '@/lib/dom/keep-focus'
import { ROUTES } from '@/lib/routes'
import { normalizeText } from '@/lib/text/normalize'
import { clinicToday } from '@/lib/time/clinic-date'
import { isSearchable } from '@/modules/arrival/classify-query'
import { arrivalQueries } from '@/modules/arrival/query/arrival.query'
import type { SearchResult } from '@/modules/arrival/schema/search.schema'

import styles from './arrival-search.module.scss'
import { rememberArrivalQuery } from './handoff'
import { SearchResultRow } from './SearchResultRow'
import { RegisterNewPatientLink } from './RegisterNewPatientLink'

const DEBOUNCE_MS = 250
const SKELETON_AFTER_MS = 300
const SLOW_AFTER_MS = 4_000
/** Same-name hint threshold: «Hay 5 “Canela”…». */
const SAME_NAME_HINT_MIN = 3

function mostRepeatedName(result: SearchResult): { name: string; count: number } | null {
  const counts = new Map<string, { name: string; count: number }>()
  for (const hit of result.patients) {
    const key = normalizeText(hit.name)
    const entry = counts.get(key) ?? { name: hit.name, count: 0 }
    entry.count += 1
    counts.set(key, entry)
  }
  let best: { name: string; count: number } | null = null
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) best = entry
  }
  return best && best.count >= SAME_NAME_HINT_MIN ? best : null
}

type ArrivalSearchProps = {
  /**
   * `arrival` (default): a pet opens its arrival screen, owners offer a new pet, «Registrar nuevo
   * paciente» is at hand. `records` («Expedientes»): the same search, but a pet opens its expediente
   * and there are no arrival actions; the box is focused on open.
   */
  mode?: 'arrival' | 'records'
  /** Line under the title («mar, 1 dic · Próximo turno 12»). Without it, the intro hint shows there. */
  subtitle?: ReactNode
  /** Shown under the search while the box is empty («today» dashboard); typing replaces it with results. */
  dashboard?: ReactNode
}

export function ArrivalSearch({ mode = 'arrival', subtitle, dashboard }: ArrivalSearchProps = {}) {
  const records = mode === 'records'
  const copy = records ? { ...arrivalSearchCopy, ...recordSearchCopy } : arrivalSearchCopy
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  // «Expedientes» is only a search: on desktop it opens ready to type. Not on phones, where focus
  // would pop the keyboard over the screen. A stable ref callback, so it runs once, on mount.
  const setInput = useCallback(
    (element: HTMLInputElement | null) => {
      inputRef.current = element
      if (element && records && hasFinePointer()) element.focus()
    },
    [records],
  )
  const helperId = useId()
  const hintId = useId()
  const resultsId = useId()
  const online = useOnlineStatus()

  const debounced = useDebouncedValue(query.trim(), DEBOUNCE_MS)
  const searchable = isSearchable(debounced)

  const search = useQuery({
    ...arrivalQueries.search(debounced),
    enabled: searchable && online,
    // While a refined search loads, keep the previous results on screen (dimmed), not a blank list.
    placeholderData: keepPreviousData,
  })

  const typing = query.trim() !== debounced
  const showSkeleton = useElapsedFlag(search.isFetching && !search.data, SKELETON_AFTER_MS)
  const isSlow = useElapsedFlag(search.isFetching, SLOW_AFTER_MS)

  const active = focused || query.length > 0
  const trimmed = query.trim()
  // Empty box: the dashboard and its register CTA. Any text: search results, exactly as before.
  const idle = trimmed.length === 0
  const showDashboard = idle && dashboard !== undefined
  const tooShort = trimmed.length > 0 && !isSearchable(trimmed)
  // A cleared box shows nothing of the last search while the debounce catches up.
  const result = searchable && !idle ? search.data : undefined
  const fetching = search.isFetching && !idle
  const isRefining = fetching && search.isPlaceholderData
  // Placeholder data belongs to the previous query: show its rows dimmed, but never
  // its count or «no encontramos» for the current query.
  const resultIsCurrent = result !== undefined && !search.isPlaceholderData && !typing
  const numeric = /\d/.test(debounced) && !/\p{Letter}/u.test(debounced)
  const sameName = result ? mostRepeatedName(result) : null
  // «Expedientes» lists pets only (owners are an arrival action: a new pet for them).
  const total = result ? result.patients.length + (records ? 0 : result.people.length) : 0
  const today = clinicToday()

  const clear = () => {
    setQuery('')
    inputRef.current?.focus()
  }

  const cancel = () => {
    setQuery('')
    inputRef.current?.blur()
  }

  return (
    <section
      className={[
        styles['arrival-search'],
        active ? styles['arrival-search--active'] : '',
        dashboard !== undefined ? styles['arrival-search--with-dashboard'] : '',
      ].join(' ')}
    >
      <header className={styles['arrival-search__intro']}>
        <div className={styles['arrival-search__heading']}>
          <h1 className={styles['arrival-search__title']}>{copy.title}</h1>
          <p className={styles['arrival-search__hint']}>{subtitle ?? copy.intro}</p>
        </div>
        {showDashboard ? (
          <div className={styles['arrival-search__header-cta']}>
            <RegisterNewPatientLink />
          </div>
        ) : null}
      </header>

      {!online ? (
        <p role="status" className={styles['arrival-search__banner']}>
          {copy.offline}
        </p>
      ) : null}

      <form role="search" className={styles['arrival-search__bar']} onSubmit={(event) => event.preventDefault()}>
        <label className={styles['arrival-search__field']}>
          <span className={styles['arrival-search__label']}>{copy.label}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true" className={styles['arrival-search__search-icon']}>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={setInput}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={copy.placeholder}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby={subtitle !== undefined && idle ? `${hintId} ${helperId}` : helperId}
            aria-controls={resultsId}
            className={styles['arrival-search__input']}
          />
          {query.length > 0 ? (
            <button
              type="button"
              onClick={clear}
              aria-label={copy.clear}
              className={styles['arrival-search__clear']}
              // Keep focus (and the keyboard) on the input.
              onMouseDown={(event) => event.preventDefault()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          ) : null}
        </label>
        {active ? (
          <button type="button" onClick={cancel} className={styles['arrival-search__cancel']}>
            {copy.cancel}
          </button>
        ) : null}
      </form>

      {subtitle !== undefined && idle ? (
        <p id={hintId} className={styles['arrival-search__idle-hint']}>
          {copy.intro}
        </p>
      ) : null}

      <p
        id={helperId}
        className={`${styles['arrival-search__helper']} ${showDashboard ? styles['arrival-search__helper--idle'] : ''}`}
        aria-live="polite"
      >
        {tooShort
          ? copy.tooShort
          : resultIsCurrent
            ? `${numeric ? copy.searchingByNumber : copy.searchingByName} · ${copy.resultCount(total)}`
            : searchable && fetching
              ? copy.searching
              : ''}
      </p>
      {isSlow && !idle ? <p className={styles['arrival-search__slow']}>{copy.slow}</p> : null}

      <div
        id={resultsId}
        className={`${styles['arrival-search__results']} ${isRefining ? styles['arrival-search__results--refining'] : ''}`}
        aria-busy={fetching}
      >
        {showSkeleton && !idle ? (
          <ListSkeleton rows={3} lines={3} media="tile" trailing={false} separated />
        ) : null}

        {search.isError && !idle && !result ? (
          <Alert
            tone="error"
            role="alert"
            title={copy.error}
            actions={
              <Button variant="secondary" size="sm" onClick={() => search.refetch()}>
                {copy.retry}
              </Button>
            }
          />
        ) : null}

        {result && sameName ? (
          <Alert tone="info">{copy.sameNameHint(sameName.count, sameName.name)}</Alert>
        ) : null}

        {result && result.patients.length > 0 ? (
          <ul className={styles['arrival-search__list']}>
            {result.patients.map((hit) => (
              <SearchResultRow
                key={hit.id}
                hit={hit}
                today={today}
                href={records ? ROUTES.patientRecord(hit.id) : undefined}
              />
            ))}
          </ul>
        ) : null}

        {!records && result && result.people.length > 0 ? (
          <ul className={styles['arrival-search__list']}>
            {result.people.map((person) => (
              <li key={person.id} className={styles['arrival-search__person']}>
                <Link href={ROUTES.arrivalNewPatient({ ownerId: person.id })} className={styles['arrival-search__person-link']}>
                  <span className={styles['arrival-search__person-icon']}>
                    <Icon name="plus" />
                  </span>
                  <span className={styles['arrival-search__person-text']}>
                    <span className={styles['arrival-search__person-title']}>{copy.newPetFor(person.displayName)}</span>{' '}
                    <span className={styles['arrival-search__person-meta']}>
                      {[person.phoneMasked, person.duiMasked, copy.petCount(person.petCount)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {resultIsCurrent && total === 0 && !fetching ? (
          <div className={styles['arrival-search__empty']}>
            <p className={styles['arrival-search__empty-title']}>{copy.noResults(debounced)}</p>
            <p>{copy.noResultsHint}</p>
          </div>
        ) : null}
      </div>

      {showDashboard ? (
        <>
          {dashboard}
          <div className={`${styles['arrival-search__register']} ${styles['arrival-search__register--idle']}`}>
            <RegisterNewPatientLink raised className={styles['arrival-search__register-idle-link']} />
          </div>
        </>
      ) : null}

      {!records && active && trimmed.length > 0 ? (
        <div className={styles['arrival-search__register']}>
          <ButtonLink
            href={ROUTES.arrivalNewPatient()}
            size="lg"
            iconStart="plus"
            raised
            onPointerDown={keepFocus}
            onClick={() => rememberArrivalQuery(trimmed)}
            className={styles['arrival-search__register-button']}
          >
            {copy.registerNew}
          </ButtonLink>
        </div>
      ) : null}
    </section>
  )
}
