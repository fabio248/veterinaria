'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { QueueStatus } from '@/generated/prisma/enums'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { deleteCopy } from '@/i18n/es/arrival'
import { errorMessage } from '@/i18n/es/errors'
import { formatTime } from '@/i18n/es/format'
import { QUEUE_VIEW, QUEUE_VIEW_EMPTY, QUEUE_VIEW_LABEL, queueCopy as copy, type QueueView } from '@/i18n/es/queue'
import { ERROR_CODE } from '@/lib/errors'
import { makeShellChromeInert } from '@/lib/dom/shell-chrome'
import { api, ApiRequestError } from '@/lib/http/api-client'
import { rememberQueueScroll, rememberQueueSearch, savedQueueScroll } from '@/lib/navigation/queue-return'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { CLINIC_TIME_ZONE } from '@/lib/time/clinic-date'
import type { QueueActionResult, QueueEntryView, QueueSnapshot } from '@/modules/queue/schema/queue.schema'

import { EntryDetail, QUEUE_QUERY_KEY } from './EntryDetail'
import styles from './queue-board.module.scss'
import { QueueRow } from './QueueRow'

const POLL_MS = 5_000
const STALE_AFTER_MS = 30_000
const VIEWS = Object.values(QUEUE_VIEW)

const DAY_LABEL = new Intl.DateTimeFormat('es-SV', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: CLINIC_TIME_ZONE,
})

function entriesFor(snapshot: QueueSnapshot, view: QueueView): QueueEntryView[] {
  switch (view) {
    case QUEUE_VIEW.WAITING:
      return snapshot.waiting
    case QUEUE_VIEW.IN_CONSULTATION:
      return [...snapshot.openFromPreviousDays, ...snapshot.inConsultation]
    case QUEUE_VIEW.NO_SHOW:
      return snapshot.noShow
    case QUEUE_VIEW.DONE:
      return snapshot.done
    case QUEUE_VIEW.CANCELLED:
      return snapshot.cancelled
  }
}

function allEntries(snapshot: QueueSnapshot) {
  return [
    ...snapshot.waiting,
    ...snapshot.inConsultation,
    ...snapshot.noShow,
    ...snapshot.done,
    ...snapshot.cancelled,
    ...snapshot.openFromPreviousDays,
  ]
}

export function QueueBoard({ initialSnapshot }: { initialSnapshot: QueueSnapshot }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const online = useOnlineStatus()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [deletedPatient, setDeletedPatient] = useState<{ id: string; name: string } | null>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const detailHeadingId = useId()
  // Below the desktop breakpoint the detail is a modal sheet over the list.
  const detailIsModal = useMediaQuery('(max-width: 1023.98px)')
  const [conflictHead, setConflictHead] = useState<QueueEntryView | null>(null)

  const viewParam = searchParams.get('ver')
  const view: QueueView = VIEWS.includes(viewParam as QueueView) ? (viewParam as QueueView) : QUEUE_VIEW.WAITING

  // Coming back to the queue (after registering an arrival, from the expediente…): the cached
  // snapshot is older than the one the server just rendered, so show the fresh one right away
  // instead of the stale list until the next poll. Runs once, before the query subscribes.
  useState(() => {
    const cached = queryClient.getQueryData<QueueSnapshot>(QUEUE_QUERY_KEY)
    if (cached && Date.parse(cached.serverNow) < Date.parse(initialSnapshot.serverNow)) {
      queryClient.setQueryData(QUEUE_QUERY_KEY, initialSnapshot, { updatedAt: Date.parse(initialSnapshot.serverNow) })
    }
  })

  // The view is in the URL; mirror it so links on other screens return to it (see queue-return).
  const search = searchParams.toString()
  useEffect(() => {
    rememberQueueSearch(search)
  }, [search])

  // Keep the scroll position across a round trip (new arrival, expediente, reload) for the same view.
  // Layout effect: stop listening before the next page's scroll-to-top can overwrite the saved value.
  useLayoutEffect(() => {
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => rememberQueueScroll(search, window.scrollY))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [search])
  useEffect(() => {
    const y = savedQueueScroll(search)
    if (!y) return
    // After the router's own scroll handling for this navigation.
    const frame = requestAnimationFrame(() => window.scrollTo(0, y))
    return () => cancelAnimationFrame(frame)
    // Only when arriving at the page; switching views starts at the top as before.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const queue = useQuery({
    queryKey: QUEUE_QUERY_KEY,
    queryFn: ({ signal }) => api.get<QueueSnapshot>(API_ROUTES.queue, { signal }),
    initialData: initialSnapshot,
    initialDataUpdatedAt: Date.parse(initialSnapshot.serverNow),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 2_000,
  })
  const snapshot = queue.data
  const now = useNow(1_000, Date.parse(initialSnapshot.serverNow))
  // Wait times use the server clock, not the phone's.
  const serverOffset = Date.parse(snapshot.serverNow) - queue.dataUpdatedAt
  const minutesSince = (iso: string | null) =>
    iso ? Math.max(0, Math.floor((now + serverOffset - Date.parse(iso)) / 60_000)) : null

  const callNext = useMutation({
    mutationFn: (expectedEntryId: string) =>
      api.post<QueueActionResult>(API_ROUTES.queueCallNext, { expectedEntryId }),
    onSuccess: (result) => {
      setConflictHead(null)
      setSelectedId(result.entry.id)
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === ERROR_CODE.QUEUE_HEAD_CHANGED) {
        setConflictHead((error.details?.head as QueueEntryView | undefined) ?? null)
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUEUE_QUERY_KEY }),
  })

  const setView = (next: QueueView) => {
    router.replace(next === QUEUE_VIEW.WAITING ? pathname : `${pathname}?ver=${next}`, { scroll: false })
  }

  const entries = entriesFor(snapshot, view)
  const selected = selectedId ? (allEntries(snapshot).find((entry) => entry.id === selectedId) ?? null) : null

  /** Close the detail and give focus back to the row that opened it (or the list). */
  const closeDetail = useCallback((returnFocusTo: string | null) => {
    setSelectedId(null)
    requestAnimationFrame(() => {
      const row = returnFocusTo
        ? mainRef.current?.querySelector<HTMLElement>(`[data-entry-id="${returnFocusTo}"]`)
        : null
      ;(row ?? mainRef.current?.querySelector<HTMLElement>('h1'))?.focus()
    })
  }, [])

  // A refresh removed the open entry (e.g. another phone deleted it): close cleanly
  // (adjusting state during render, React's pattern for derived state) and move focus
  // to the list heading so it isn't lost.
  const [lostSelection, setLostSelection] = useState(0)
  if (selectedId && !selected) {
    setSelectedId(null)
    setLostSelection((count) => count + 1)
  }
  useEffect(() => {
    if (lostSelection > 0) mainRef.current?.querySelector<HTMLElement>('h1')?.focus()
  }, [lostSelection])

  // The modal sheet covers the whole app: the shell chrome goes inert along with the list.
  const modalOpen = Boolean(selected) && detailIsModal
  useEffect(() => {
    if (!modalOpen) return
    return makeShellChromeInert()
  }, [modalOpen])

  useEffect(() => {
    if (!selectedId) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDetail(selectedId)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selectedId, closeDetail])

  const restorePatient = useMutation({
    mutationFn: (patientId: string) => api.post(API_ROUTES.patientRestore(patientId), {}),
    onSuccess: (_result, patientId) => {
      setAnnouncement(deleteCopy.restored(deletedPatient?.id === patientId ? deletedPatient.name : ''))
      setDeletedPatient(null)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUEUE_QUERY_KEY }),
  })
  const head = snapshot.waiting.find((entry) => entry.status === QueueStatus.WAITING) ?? null
  const totalToday = allEntries(snapshot).length - snapshot.openFromPreviousDays.length

  const emergencies = snapshot.waiting.filter((entry) => entry.isEmergency)
  const regular = snapshot.waiting.filter((entry) => !entry.isEmergency)
  const groupOf = (entry: QueueEntryView) => (entry.isEmergency ? emergencies : regular)
  const neighbours = (entry: QueueEntryView) => {
    const group = groupOf(entry)
    const index = group.findIndex((candidate) => candidate.id === entry.id)
    return { previous: index > 0 ? group[index - 1] : null, next: index >= 0 ? (group[index + 1] ?? null) : null }
  }

  const ageMs = now - queue.dataUpdatedAt
  const isStale = ageMs > STALE_AFTER_MS
  const lastUpdate = formatTime(new Date(queue.dataUpdatedAt).toISOString())

  const rowMinutes = (entry: QueueEntryView) =>
    entry.status === QueueStatus.IN_CONSULTATION
      ? minutesSince(entry.startedAt)
      : entry.status === QueueStatus.WAITING || entry.status === QueueStatus.CALLED
        ? minutesSince(entry.arrivedAt)
        : null

  const renderList = (list: QueueEntryView[]) => (
    <ul className={styles['queue-board__list']}>
      {list.map((entry) => (
        <QueueRow
          key={entry.id}
          entry={entry}
          minutes={rowMinutes(entry)}
          selected={entry.id === selectedId}
          onSelect={() => (entry.id === selectedId ? closeDetail(entry.id) : setSelectedId(entry.id))}
        />
      ))}
    </ul>
  )

  return (
    <div className={`${styles['queue-board']} ${selected ? styles['queue-board--with-detail'] : ''}`}>
      <div
        ref={mainRef}
        className={styles['queue-board__main']}
        // While the modal sheet is open, the list behind it is out of reach (keyboard and screen readers).
        inert={modalOpen}
      >
        <header className={styles['queue-board__header']}>
          <h1 tabIndex={-1} className={styles['queue-board__title']}>
            {copy.title} <span className={styles['queue-board__date']}>· {DAY_LABEL.format(new Date(snapshot.serverNow))}</span>
          </h1>
          <p className={styles['queue-board__summary']}>
            {copy.summary(snapshot.waiting.length, snapshot.inConsultation.length, snapshot.done.length)}
          </p>
          <p className={`${styles['queue-board__freshness']} ${isStale ? styles['queue-board__freshness--stale'] : ''}`}>
            {isStale ? copy.staleSince(lastUpdate) : copy.updatedAgo(Math.max(0, Math.round(ageMs / 1000)))}
            {isStale ? (
              <button type="button" onClick={() => queue.refetch()} className={styles['queue-board__refresh']}>
                {copy.refresh}
              </button>
            ) : null}
          </p>
        </header>

        {!online ? (
          <p role="status" className={styles['queue-board__banner']}>
            {copy.offline(lastUpdate)}
          </p>
        ) : null}

        <nav aria-label={copy.viewsLabel} className={styles['queue-board__views']}>
          {VIEWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === view}
              onClick={() => setView(option)}
              className={styles['queue-board__view']}
            >
              {QUEUE_VIEW_LABEL[option]}{' '}
              <span className={styles['queue-board__count']}>{entriesFor(snapshot, option).length}</span>
            </button>
          ))}
        </nav>

        {view === QUEUE_VIEW.WAITING ? (
          <div className={styles['queue-board__call']}>
            {conflictHead ? (
              <div role="alert" className={styles['queue-board__conflict']}>
                <p>{copy.headChanged(conflictHead.turnNumber, conflictHead.patient.name)}</p>
                <div className={styles['queue-board__conflict-actions']}>
                  <button
                    type="button"
                    disabled={!online || callNext.isPending}
                    onClick={() => callNext.mutate(conflictHead.id)}
                    className={styles['queue-board__call-button']}
                  >
                    {copy.callInstead(conflictHead.patient.name)}
                  </button>
                  <button type="button" onClick={() => setConflictHead(null)} className={styles['queue-board__plain-button']}>
                    {copy.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={!head || !online || callNext.isPending}
                onClick={() => head && callNext.mutate(head.id)}
                className={styles['queue-board__call-button']}
              >
                {callNext.isPending ? copy.calling : head ? copy.callNext(head.turnNumber, head.patient.name) : copy.callNextEmpty}
              </button>
            )}
            {callNext.isError && !conflictHead ? (
              <p role="alert" className={styles['queue-board__error']}>
                {errorMessage(callNext.error)}
              </p>
            ) : null}
          </div>
        ) : null}

        {deletedPatient ? (
          <div role="status" className={styles['queue-board__toast']}>
            <span>{deleteCopy.deleted(deletedPatient.name)}</span>
            <button
              type="button"
              disabled={restorePatient.isPending || !online}
              onClick={() => restorePatient.mutate(deletedPatient.id)}
              className={styles['queue-board__plain-button']}
            >
              {restorePatient.isPending ? deleteCopy.restoring : deleteCopy.undo}
            </button>
          </div>
        ) : null}
        {restorePatient.isError ? (
          <p role="alert" className={styles['queue-board__error']}>
            {errorMessage(restorePatient.error)}
          </p>
        ) : null}

        <p aria-live="polite" className={styles['queue-board__announcement']}>
          {announcement}
        </p>

        {queue.isError && !queue.data ? (
          <div role="alert" className={styles['queue-board__empty']}>
            <p>{copy.loadFailed}</p>
            <button type="button" onClick={() => queue.refetch()} className={styles['queue-board__plain-button']}>
              {copy.retry}
            </button>
          </div>
        ) : null}

        {view === QUEUE_VIEW.WAITING && totalToday === 0 ? (
          <div className={styles['queue-board__empty']}>
            <p>{copy.emptyDay}</p>
            <Link href={ROUTES.arrival} className={styles['queue-board__plain-button']}>
              {copy.registerArrival}
            </Link>
          </div>
        ) : view === QUEUE_VIEW.WAITING && snapshot.waiting.length === 0 ? (
          <p className={styles['queue-board__empty']}>{copy.allDone(snapshot.done.length)}</p>
        ) : entries.length === 0 ? (
          <p className={styles['queue-board__empty']}>{QUEUE_VIEW_EMPTY[view]}</p>
        ) : view === QUEUE_VIEW.WAITING ? (
          <>
            {emergencies.length > 0 ? (
              <section className={styles['queue-board__group']}>
                <h2 className={`${styles['queue-board__group-title']} ${styles['queue-board__group-title--emergency']}`}>
                  ⚠ {copy.groupEmergency(emergencies.length)}
                </h2>
                {renderList(emergencies)}
              </section>
            ) : null}
            {regular.length > 0 ? (
              <section className={styles['queue-board__group']}>
                {emergencies.length > 0 ? (
                  <h2 className={styles['queue-board__group-title']}>{copy.groupWaiting(regular.length)}</h2>
                ) : null}
                {renderList(regular)}
              </section>
            ) : null}
          </>
        ) : view === QUEUE_VIEW.IN_CONSULTATION && snapshot.openFromPreviousDays.length > 0 ? (
          <>
            <section className={styles['queue-board__group']}>
              <h2 className={styles['queue-board__group-title']}>
                {copy.openFromPreviousDays(snapshot.openFromPreviousDays.length)}
              </h2>
              {renderList(snapshot.openFromPreviousDays)}
            </section>
            {renderList(snapshot.inConsultation)}
          </>
        ) : (
          renderList(entries)
        )}
      </div>

      {selected ? (
        <>
          <div className={styles['queue-board__backdrop']} onClick={() => closeDetail(selected.id)} aria-hidden="true" />
          <aside
            className={styles['queue-board__detail']}
            role={detailIsModal ? 'dialog' : undefined}
            aria-modal={detailIsModal ? true : undefined}
            aria-labelledby={detailIsModal ? detailHeadingId : undefined}
          >
            <EntryDetail
              key={selected.id}
              entry={selected}
              {...neighbours(selected)}
              online={online}
              headingId={detailHeadingId}
              onClose={() => closeDetail(selected.id)}
              onDone={(message) => {
                setAnnouncement(message)
                closeDetail(selected.id)
              }}
              onPatientDeleted={(patient) => {
                setDeletedPatient(patient)
                setAnnouncement(deleteCopy.deleted(patient.name))
                closeDetail(null)
              }}
            />
          </aside>
        </>
      ) : null}
    </div>
  )
}
