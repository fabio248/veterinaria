'use client'

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'

import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useElapsedFlag } from '@/hooks/useElapsedFlag'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { arrivalSearchCopy as copy } from '@/i18n/es/arrival'
import { keepFocus } from '@/lib/dom/keep-focus'
import { api } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { normalizeText } from '@/lib/text/normalize'
import { clinicToday } from '@/lib/time/clinic-date'
import { isSearchable } from '@/modules/arrival/classify-query'
import type { SearchResult } from '@/modules/arrival/schema/search.schema'

import styles from './arrival-search.module.scss'
import { readArrivalSearch, rememberArrivalQuery, saveArrivalSearch } from './handoff'
import { SearchResultRow } from './SearchResultRow'

const DEBOUNCE_MS = 250
const SKELETON_AFTER_MS = 300
const SLOW_AFTER_MS = 4_000
const SEARCH_STALE_MS = 30_000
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

export function ArrivalSearch() {
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const helperId = useId()
  const resultsId = useId()
  const online = useOnlineStatus()

  // Back from a result («Volver», «Cancelar», browser Back): restore the search. On desktop the
  // box is focused on load, ready to type (on phones the tap focuses it, to keep the keyboard).
  useEffect(() => {
    const saved = readArrivalSearch()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is client-only: reading it during render would mismatch the server HTML.
    if (saved) setQuery(saved)
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) inputRef.current?.focus()
  }, [])
  const updateQuery = (next: string) => {
    setQuery(next)
    saveArrivalSearch(next.trim() ? next : '')
  }

  const debounced = useDebouncedValue(query.trim(), DEBOUNCE_MS)
  const searchable = isSearchable(debounced)

  const search = useQuery({
    queryKey: ['arrival-search', debounced],
    queryFn: ({ signal }) => api.post<SearchResult>(API_ROUTES.arrivalSearch, { q: debounced }, { signal }),
    enabled: searchable && online,
    placeholderData: keepPreviousData,
    staleTime: SEARCH_STALE_MS,
  })

  const typing = query.trim() !== debounced
  const showSkeleton = useElapsedFlag(search.isFetching && !search.data, SKELETON_AFTER_MS)
  const isSlow = useElapsedFlag(search.isFetching, SLOW_AFTER_MS)

  const active = focused || query.length > 0
  const trimmed = query.trim()
  const tooShort = trimmed.length > 0 && !isSearchable(trimmed)
  const result = searchable ? search.data : undefined
  const isRefining = search.isFetching && search.isPlaceholderData
  // Placeholder data belongs to the previous query: show its rows dimmed, but never
  // its count or «no encontramos» for the current query.
  const resultIsCurrent = result !== undefined && !search.isPlaceholderData && !typing
  const numeric = /\d/.test(debounced) && !/\p{Letter}/u.test(debounced)
  const sameName = result ? mostRepeatedName(result) : null
  const total = result ? result.patients.length + result.people.length : 0
  const today = clinicToday()

  const clear = () => {
    updateQuery('')
    inputRef.current?.focus()
  }

  const cancel = () => {
    updateQuery('')
    inputRef.current?.blur()
  }

  return (
    <section className={`${styles['arrival-search']} ${active ? styles['arrival-search--active'] : ''}`}>
      <header className={styles['arrival-search__intro']}>
        <h1 className={styles['arrival-search__title']}>{copy.title}</h1>
        <p className={styles['arrival-search__hint']}>{copy.intro}</p>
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
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={copy.placeholder}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby={helperId}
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

      <p id={helperId} className={styles['arrival-search__helper']} aria-live="polite">
        {tooShort
          ? copy.tooShort
          : resultIsCurrent
            ? `${numeric ? copy.searchingByNumber : copy.searchingByName} · ${copy.resultCount(total)}`
            : searchable && search.isFetching
              ? copy.searching
              : ''}
      </p>
      {isSlow ? <p className={styles['arrival-search__slow']}>{copy.slow}</p> : null}

      <div
        id={resultsId}
        className={`${styles['arrival-search__results']} ${isRefining ? styles['arrival-search__results--refining'] : ''}`}
        aria-busy={search.isFetching}
      >
        {showSkeleton ? (
          <ul className={styles['arrival-search__list']} aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <li key={index} className={styles['arrival-search__skeleton']} />
            ))}
          </ul>
        ) : null}

        {search.isError && !result ? (
          <div role="alert" className={styles['arrival-search__error']}>
            <p>{copy.error}</p>
            <button type="button" onClick={() => search.refetch()} className={styles['arrival-search__retry']}>
              {copy.retry}
            </button>
          </div>
        ) : null}

        {result && sameName ? (
          <p className={styles['arrival-search__same-name']}>{copy.sameNameHint(sameName.count, sameName.name)}</p>
        ) : null}

        {result && result.patients.length > 0 ? (
          <ul className={styles['arrival-search__list']}>
            {result.patients.map((hit) => (
              <SearchResultRow key={hit.id} hit={hit} today={today} />
            ))}
          </ul>
        ) : null}

        {result && result.people.length > 0 ? (
          <ul className={styles['arrival-search__list']}>
            {result.people.map((person) => (
              <li key={person.id} className={styles['arrival-search__person']}>
                <Link href={ROUTES.arrivalNewPatient({ ownerId: person.id })} className={styles['arrival-search__person-link']}>
                  <span className={styles['arrival-search__person-title']}>{copy.newPetFor(person.displayName)}</span>
                  <span className={styles['arrival-search__person-meta']}>
                    {[person.phoneMasked, person.duiMasked, copy.petCount(person.petCount)].filter(Boolean).join(' · ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {resultIsCurrent && total === 0 && !search.isFetching ? (
          <div className={styles['arrival-search__empty']}>
            <p className={styles['arrival-search__empty-title']}>{copy.noResults(debounced)}</p>
            <p>{copy.noResultsHint}</p>
          </div>
        ) : null}
      </div>

      {active && trimmed.length > 0 ? (
        <div className={styles['arrival-search__register']}>
          <Link
            href={ROUTES.arrivalNewPatient()}
            onPointerDown={keepFocus}
            onClick={() => rememberArrivalQuery(trimmed)}
            className={styles['arrival-search__register-button']}
          >
            {copy.registerNew}
          </Link>
        </div>
      ) : null}
    </section>
  )
}
