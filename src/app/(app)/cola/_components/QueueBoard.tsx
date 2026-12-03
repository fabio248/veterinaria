'use client'

import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useId, useRef, useState } from 'react'

import { Button, ButtonLink, Icon, SegmentedControl } from '@/components/ui'
import { QueueStatus } from '@/generated/prisma/enums'
import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useFocusRequest } from '@/hooks/useFocusRequest'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useNow } from '@/hooks/useNow'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useShellChromeInert } from '@/hooks/useShellChromeInert'
import { useSwipeToClose } from '@/hooks/useSwipeToClose'
import { deleteCopy } from '@/i18n/es/arrival'
import { errorMessage } from '@/i18n/es/errors'
import { formatTime } from '@/i18n/es/format'
import { QUEUE_VIEW, QUEUE_VIEW_EMPTY, QUEUE_VIEW_LABEL, queueCopy as copy, type QueueView } from '@/i18n/es/queue'
import { dailyQueueReportCopy, reportButtonCopy } from '@/i18n/es/reports'
import { ERROR_CODE } from '@/lib/errors'
import { api, ApiRequestError } from '@/lib/http/api-client'
import { API_ROUTES, ROUTES } from '@/lib/routes'
import { CLINIC_TIME_ZONE } from '@/lib/time/clinic-date'
import { arrivalKeys } from '@/modules/arrival/query/arrival.query'
import { patientKeys } from '@/modules/patients/query/patient.query'
import { queueKeys, queueQueries } from '@/modules/queue/query/queue.query'
import type { QueueActionResult, QueueEntryView } from '@/modules/queue/schema/queue.schema'
import { PdfDownloadButton } from '@/modules/reports/components/PdfDownloadButton'

import { EntryDetail, type QueueViewer } from './EntryDetail'
import styles from './queue-board.module.scss'
import { QueueRow } from './QueueRow'
import { ALL_VIEWS, allEntries, entriesFor, nextToCall, PRIMARY_VIEWS, SECONDARY_VIEWS } from './queue-views'

/** Wait minutes only change once a minute: the board doesn't need a per-second clock. */
const WAIT_TICK_MS = 30_000
const STALE_AFTER_MS = 30_000

const DAY_LABEL = new Intl.DateTimeFormat('es-SV', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: CLINIC_TIME_ZONE,
})

type QueueBoardProps = {
  /** The signed-in user: decides between «Tomar la consulta» and the attending vet's actions. */
  viewer: QueueViewer
}

export function QueueBoard({ viewer }: QueueBoardProps) {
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
  /** The filter on, or null for the whole day (the default): waiting, then in consultation, then done. */
  const view: QueueView | null = ALL_VIEWS.includes(viewParam as QueueView) ? (viewParam as QueueView) : null

  // The page fetched the snapshot on the server and hydrated it: this never suspends on first load.
  const queue = useSuspenseQuery(queueQueries.today())
  const snapshot = queue.data
  // The clock starts at the server's time of the first snapshot, so server and client render the same.
  const [initialNow] = useState(() => Date.parse(snapshot.serverNow))
  // Coarse clock for the rows' wait minutes; every poll also brings it forward. The per-second
  // «actualizado hace…» ticks inside QueueFreshness, so it doesn't re-render the board.
  const tick = useNow(WAIT_TICK_MS, initialNow)
  const now = Math.max(tick, queue.dataUpdatedAt)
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: queueKeys.all }),
  })

  // The view is client state kept in the URL: the History API updates `useSearchParams` without
  // asking the server for the page (and a fresh snapshot) again.
  const setView = (next: QueueView | null) => {
    window.history.replaceState(null, '', next ? `${pathname}?ver=${next}` : pathname)
  }
  const showsWaiting = view === null || view === QUEUE_VIEW.WAITING

  const entries = view ? entriesFor(snapshot, view) : []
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
  const [lostSelection, setLostSelection] = useState<{ entryId: string } | null>(null)
  if (selectedId && !selected) {
    setSelectedId(null)
    setLostSelection({ entryId: selectedId })
  }
  useFocusRequest(lostSelection, () => {
    mainRef.current?.querySelector<HTMLElement>('h1')?.focus()
    return true
  })

  // The modal sheet covers the whole app: the shell chrome goes inert along with the list.
  const modalOpen = Boolean(selected) && detailIsModal
  useShellChromeInert(modalOpen)
  // EntryDetail focuses its heading when it mounts; as a modal sheet, Tab then wraps inside it and
  // Escape closes it. closeDetail decides where focus goes back.
  const closeSelected = () => {
    if (selectedId) closeDetail(selectedId)
  }
  const detailFocusTrap = useFocusTrap({ enabled: modalOpen, restoreFocus: false, onEscape: closeSelected })
  // Beside the list (desktop), or with focus on <body>: Escape anywhere closes the detail, unless a
  // popup is open on top (it closes first).
  useEscapeKey(Boolean(selectedId), closeSelected)

  // Swipe the sheet down to close it (phones). Both setups are ref callbacks on the same element.
  // Stable between selections, so the 1 s clock and polling re-renders don't reset a drag.
  const closeOnSwipe = useCallback(() => {
    if (selectedId) closeDetail(selectedId)
  }, [selectedId, closeDetail])
  const swipeRef = useSwipeToClose({ enabled: modalOpen, onClose: closeOnSwipe })
  const trapRef = detailFocusTrap.ref
  const detailRef = useCallback(
    (node: HTMLElement | null) => {
      const untrap = trapRef(node)
      const unswipe = swipeRef(node)
      return () => {
        unswipe?.()
        untrap?.()
      }
    },
    [trapRef, swipeRef],
  )

  const restorePatient = useMutation({
    mutationFn: (patientId: string) => api.post(API_ROUTES.patientRestore(patientId), {}),
    onSuccess: (_result, patientId) => {
      setAnnouncement(deleteCopy.restored(deletedPatient?.id === patientId ? deletedPatient.name : ''))
      setDeletedPatient(null)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queueKeys.all })
      void queryClient.invalidateQueries({ queryKey: arrivalKeys.searches() })
      void queryClient.invalidateQueries({ queryKey: patientKeys.all })
    },
  })
  const head = nextToCall(snapshot.waiting)
  const totalToday = allEntries(snapshot).length - snapshot.openFromPreviousDays.length

  const emergencies = snapshot.waiting.filter((entry) => entry.isEmergency)
  const regular = snapshot.waiting.filter((entry) => !entry.isEmergency)
  const groupOf = (entry: QueueEntryView) => (entry.isEmergency ? emergencies : regular)
  const neighbours = (entry: QueueEntryView) => {
    const group = groupOf(entry)
    const index = group.findIndex((candidate) => candidate.id === entry.id)
    return { previous: index > 0 ? group[index - 1] : null, next: index >= 0 ? (group[index + 1] ?? null) : null }
  }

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

  /** Emergencies first, then the rest; `titled` heads the regular group even without emergencies. */
  const renderWaiting = (titled: boolean) => (
    <>
      {emergencies.length > 0 ? (
        <section className={styles['queue-board__group']}>
          <h2 className={`${styles['queue-board__group-title']} ${styles['queue-board__group-title--emergency']}`}>
            <Icon name="warning" />
            {copy.groupEmergency(emergencies.length)}
          </h2>
          {renderList(emergencies)}
        </section>
      ) : null}
      {regular.length > 0 ? (
        <section className={styles['queue-board__group']}>
          {titled || emergencies.length > 0 ? (
            <h2 className={styles['queue-board__group-title']}>{copy.groupWaiting(regular.length)}</h2>
          ) : null}
          {renderList(regular)}
        </section>
      ) : null}
    </>
  )

  /** Visits left open on earlier days first, then today's. */
  const renderInConsultation = (titled: boolean) => (
    <>
      {snapshot.openFromPreviousDays.length > 0 ? (
        <section className={styles['queue-board__group']}>
          <h2 className={styles['queue-board__group-title']}>
            {copy.openFromPreviousDays(snapshot.openFromPreviousDays.length)}
          </h2>
          {renderList(snapshot.openFromPreviousDays)}
        </section>
      ) : null}
      {snapshot.inConsultation.length > 0 ? (
        <section className={styles['queue-board__group']}>
          {titled || snapshot.openFromPreviousDays.length > 0 ? (
            <h2 className={styles['queue-board__group-title']}>
              {copy.groupInConsultation(snapshot.inConsultation.length)}
            </h2>
          ) : null}
          {renderList(snapshot.inConsultation)}
        </section>
      ) : null}
    </>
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
            {copy.title}
          </h1>
          <p className={styles['queue-board__freshness']}>
            <span>{DAY_LABEL.format(new Date(snapshot.serverNow))} ·</span>{' '}
            <QueueFreshness
              dataUpdatedAt={queue.dataUpdatedAt}
              initialNow={initialNow}
              lastUpdate={lastUpdate}
              onRefresh={() => queue.refetch()}
            />
          </p>
        </header>

        {!online ? (
          <p role="status" className={styles['queue-board__banner']}>
            {copy.offline(lastUpdate)}
          </p>
        ) : null}

        <div className={styles['queue-board__views']}>
          <SegmentedControl
            label={copy.viewsLabel}
            appearance="stats"
            value={view && (PRIMARY_VIEWS as readonly QueueView[]).includes(view) ? view : null}
            onChange={setView}
            onClear={() => setView(null)}
            options={PRIMARY_VIEWS.map((option) => ({
              value: option,
              label: QUEUE_VIEW_LABEL[option],
              count: entriesFor(snapshot, option).length,
            }))}
          />
          <p className={styles['queue-board__more-views']}>
            <span>{copy.moreViews}</span>
            {SECONDARY_VIEWS.map((option, index) => (
              <span key={option} className={styles['queue-board__more-view']}>
                {index > 0 ? <span aria-hidden="true">·</span> : null}
                <Button
                  variant="text"
                  size="sm"
                  aria-pressed={option === view}
                  iconStart={option === view ? 'check' : undefined}
                  onClick={() => setView(option === view ? null : option)}
                >
                  {copy.secondaryView(QUEUE_VIEW_LABEL[option], entriesFor(snapshot, option).length)}
                </Button>
              </span>
            ))}
          </p>
        </div>

        {showsWaiting ? (
          <div className={styles['queue-board__call']}>
            {conflictHead ? (
              <div role="alert" className={styles['queue-board__conflict']}>
                <p>{copy.headChanged(conflictHead.turnNumber, conflictHead.patient.name)}</p>
                <div className={styles['queue-board__conflict-actions']}>
                  <Button
                    disabled={!online}
                    loading={callNext.isPending}
                    onClick={() => callNext.mutate(conflictHead.id)}
                  >
                    {copy.callInstead(conflictHead.patient.name)}
                  </Button>
                  <Button variant="secondary" onClick={() => setConflictHead(null)}>
                    {copy.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                size="lg"
                iconStart="speaker"
                disabled={!head || !online}
                loading={callNext.isPending}
                onClick={() => head && callNext.mutate(head.id)}
                // The visible text is split over two lines; the name keeps «Llamar siguiente: Turno N · Mascota».
                aria-label={
                  callNext.isPending
                    ? undefined
                    : head
                      ? copy.callNext(head.turnNumber, head.patient.name, head.isEmergency)
                      : copy.callNextEmptyLabel
                }
                className={styles['queue-board__call-button']}
              >
                {callNext.isPending ? (
                  copy.calling
                ) : (
                  <span className={styles['queue-board__call-text']}>
                    <span className={styles['queue-board__call-title']}>{copy.callNextTitle}</span>
                    <span className={styles['queue-board__call-detail']}>
                      {head ? copy.callNextDetail(head.turnNumber, head.patient.name, head.isEmergency) : copy.callNextEmpty}
                    </span>
                  </span>
                )}
              </Button>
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
            <Button
              variant="secondary"
              disabled={!online}
              loading={restorePatient.isPending}
              onClick={() => restorePatient.mutate(deletedPatient.id)}
            >
              {restorePatient.isPending ? deleteCopy.restoring : deleteCopy.undo}
            </Button>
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
            <Button variant="secondary" onClick={() => queue.refetch()}>
              {copy.retry}
            </Button>
          </div>
        ) : null}

        {showsWaiting && totalToday === 0 && snapshot.openFromPreviousDays.length === 0 ? (
          <div className={styles['queue-board__empty']}>
            <p>{copy.emptyDay}</p>
            <ButtonLink href={ROUTES.arrival} variant="secondary">
              {copy.registerArrival}
            </ButtonLink>
          </div>
        ) : view === null ? (
          <>
            {renderWaiting(true)}
            {renderInConsultation(true)}
            {snapshot.done.length > 0 ? (
              <section className={styles['queue-board__group']}>
                <h2 className={styles['queue-board__group-title']}>{copy.groupDone(snapshot.done.length)}</h2>
                {renderList(snapshot.done)}
              </section>
            ) : null}
          </>
        ) : view === QUEUE_VIEW.WAITING && snapshot.waiting.length === 0 ? (
          <p className={styles['queue-board__empty']}>{copy.allDone(snapshot.done.length)}</p>
        ) : entries.length === 0 ? (
          <p className={styles['queue-board__empty']}>{QUEUE_VIEW_EMPTY[view]}</p>
        ) : view === QUEUE_VIEW.WAITING ? (
          renderWaiting(false)
        ) : view === QUEUE_VIEW.IN_CONSULTATION ? (
          renderInConsultation(false)
        ) : (
          renderList(entries)
        )}

        {/* The day as a printable report: everything above, every state, with totals. */}
        <div className={styles['queue-board__report']}>
          <PdfDownloadButton
            path={API_ROUTES.reports.dailyQueue}
            label={reportButtonCopy.dailyQueue}
            fallbackFileName={dailyQueueReportCopy.fileName(snapshot.clinicDate)}
            variant="ghost"
            size="sm"
          />
        </div>
      </div>

      {selected ? (
        <>
          <div className={styles['queue-board__backdrop']} onClick={() => closeDetail(selected.id)} aria-hidden="true" />
          <aside
            {...detailFocusTrap}
            ref={detailRef}
            className={styles['queue-board__detail']}
            role={detailIsModal ? 'dialog' : undefined}
            aria-modal={detailIsModal ? true : undefined}
            aria-labelledby={detailIsModal ? detailHeadingId : undefined}
          >
            {detailIsModal ? <div className={styles['queue-board__grabber']} aria-hidden="true" /> : null}
            <EntryDetail
              key={selected.id}
              entry={selected}
              viewer={viewer}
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

/**
 * «actualizado hace N s», or the stale warning with «Actualizar». Owns the per-second clock, so
 * only this text re-renders every second.
 */
function QueueFreshness({
  dataUpdatedAt,
  initialNow,
  lastUpdate,
  onRefresh,
}: {
  dataUpdatedAt: number
  initialNow: number
  lastUpdate: string
  onRefresh: () => void
}) {
  const now = useNow(1_000, initialNow)
  const ageMs = now - dataUpdatedAt

  return ageMs > STALE_AFTER_MS ? (
    <>
      <span className={styles['queue-board__stale']}>
        <Icon name="clock" />
        {copy.staleSince(lastUpdate)}
      </span>
      <Button variant="text" size="sm" onClick={onRefresh}>
        {copy.refresh}
      </Button>
    </>
  ) : (
    <span>{copy.updatedAgo(Math.max(0, Math.round(ageMs / 1000)))}</span>
  )
}
