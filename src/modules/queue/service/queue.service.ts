import 'server-only'

import type { Prisma } from '@/generated/prisma/client'
import { QueueCancelReason, QueueStatus, VisitReason, VisitStatus } from '@/generated/prisma/enums'
import { auditedCreate, auditedDeactivate, auditedReactivate, auditedUpdate, runAudited } from '@/lib/audit/audited'
import type { AuditContext, AuditTx } from '@/lib/audit/types'
import { ForbiddenError } from '@/lib/auth/authorize'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { prisma, transaction } from '@/lib/prisma'
import { ROUTES } from '@/lib/routes'
import { clinicToday, dateOnly } from '@/lib/time/clinic-date'
import { closeVisitDraftInTx, ensureVisitDraftInTx } from '@/modules/consultations/service/consultation.service'
import { maskPhone } from '@/modules/people/phone'

import { ACTIVE_STATUSES, WAITING_LIST_STATUSES } from '../constants'
import { queueEntryAudit } from '../repository/queue-audit'
import { queueRepository, type EntryWithRelations } from '../repository/queue.repository'
import {
  MOVE_DIRECTION,
  QUEUE_ACTION,
  type MoveDirection,
  type QueueAction,
  type QueueActionResult,
  type QueueEntryView,
  type QueueSnapshot,
} from '../schema/queue.schema'

const { WAITING, CALLED, IN_CONSULTATION, DONE, NO_SHOW, CANCELLED } = QueueStatus

export type EnqueueInput = {
  patientId: string
  broughtById: string
  clientRequestId: string
  reasons: VisitReason[]
  note?: string
  isEmergency: boolean
  allowDuplicate: boolean
}

/** «Emergencia» also records the EMERGENCY motivo (PO round 3), kept in sync with the flag. */
function withEmergencyReason(reasons: VisitReason[], isEmergency: boolean): VisitReason[] {
  const others = reasons.filter((reason) => reason !== VisitReason.EMERGENCY)
  return isEmergency ? [VisitReason.EMERGENCY, ...others] : others
}

function displayName(person: { firstNames: string; lastNames: string }) {
  return `${person.firstNames} ${person.lastNames}`.trim()
}

function iso(date: Date | null) {
  return date ? date.toISOString() : null
}

export function toEntryView(
  entry: EntryWithRelations,
  options: { isNewPatient?: boolean; timesToday?: number } = {},
): QueueEntryView {
  const { patient } = entry
  return {
    id: entry.id,
    turnNumber: entry.turnNumber,
    status: entry.status,
    isEmergency: entry.isEmergency,
    reasons: entry.reasons,
    note: entry.note,
    arrivedAt: entry.arrivedAt.toISOString(),
    calledAt: iso(entry.calledAt),
    startedAt: iso(entry.startedAt),
    cancelReason: entry.cancelReason,
    noShowAuto: entry.noShowAuto,
    // A cancelled visit was put back in the queue: nothing to open until it restarts.
    visitId: entry.visit && entry.visit.status !== VisitStatus.CANCELLED ? entry.visit.id : null,
    timesToday: options.timesToday ?? 1,
    patient: {
      id: patient.id,
      name: patient.name,
      fileNumber: patient.fileNumber,
      species: patient.species,
      speciesOther: patient.speciesOther,
      sex: patient.sex,
      isNew: options.isNewPatient ?? false,
      canDelete: patient._count.visits + patient._count.medicalRecords === 0,
    },
    owner: {
      id: patient.owner.id,
      displayName: displayName(patient.owner),
      phoneMasked: patient.owner.phone ? maskPhone(patient.owner.phone) : null,
    },
    attendingBy: entry.attendingBy ? { id: entry.attendingBy.id, displayName: entry.attendingBy.name } : null,
    broughtBy:
      entry.broughtById === patient.ownerId
        ? null
        : { id: entry.broughtBy.id, displayName: displayName(entry.broughtBy) },
  }
}

/**
 * Adds a patient to today's queue inside the caller's transaction. Lock order:
 * (advisory key, taken by the caller) → patient → clinic day.
 */
export async function enqueueInTransaction(tx: AuditTx, ctx: AuditContext, input: EnqueueInput, now: Date = new Date()) {
  if (!(await queueRepository.lockLivePatient(tx, input.patientId))) {
    throw new DomainError(ERROR_CODE.PATIENT_DELETED)
  }

  const clinicDate = clinicToday(now)
  await queueRepository.closePastDays(tx, clinicDate)
  const day = await queueRepository.lockClinicDay(tx, clinicDate)

  if (!input.allowDuplicate) {
    const active = await queueRepository.findActiveForPatient(tx, day.id, input.patientId)
    if (active.length > 0) throw new DomainError(ERROR_CODE.DUPLICATE_ACTIVE, { entries: active })
  }

  const turnNumber = day.lastTurnNumber + 1
  await queueRepository.setLastTurnNumber(tx, day.id, turnNumber)

  const created = await queueEntryAudit.create(tx, ctx, {
    clinicDayId: day.id,
    patientId: input.patientId,
    broughtById: input.broughtById,
    turnNumber,
    sortKey: await queueRepository.nextSortKey(tx, day.id),
    isEmergency: input.isEmergency,
    reasons: withEmergencyReason(input.reasons, input.isEmergency),
    note: input.note || null,
    clientRequestId: input.clientRequestId,
  })
  return (await queueRepository.findById(tx, created.id))!
}

type ActionContext = {
  tx: AuditTx
  audit: AuditContext
  entry: EntryWithRelations
  actorId: string
  now: Date
  /** queue:supervise: may put back or finish consultations someone else is attending. */
  canManage: boolean
}

type ActionDefinition = {
  from: readonly QueueStatus[]
  to: QueueStatus
  data: (ctx: ActionContext) => Prisma.QueueEntryUncheckedUpdateManyInput
  /** Extra condition the swap checks on the locked row; failing it is FORBIDDEN. */
  guard?: (ctx: ActionContext) => Prisma.QueueEntryWhereInput
  /** Allowed on an earlier day's entry (finishing a consultation left open overnight). */
  allowPastDay?: boolean
  /**
   * A resend that finds the entry already in the target status counts as success only
   * if this user made the change; otherwise someone else took the turn.
   */
  ownerOf?: (entry: EntryWithRelations) => string | null
  before?: (ctx: ActionContext) => Promise<void>
  after?: (ctx: ActionContext) => Promise<void>
}

/**
 * Share-locks the patient so a concurrent «Eliminar paciente» can't slip in, and refuses a
 * deleted one. For every action that puts the entry back in play or starts a consultation.
 */
async function requireLivePatient({ tx, entry }: ActionContext) {
  if (!(await queueRepository.lockLivePatient(tx, entry.patientId))) {
    throw new DomainError(ERROR_CODE.PATIENT_DELETED)
  }
}

async function closeVisitConsultation(tx: AuditTx, audit: AuditContext, visitId: string) {
  let result
  try {
    result = await closeVisitDraftInTx(tx, audit.actor, visitId)
  } catch (error) {
    if (error instanceof ForbiddenError) throw new DomainError(ERROR_CODE.FORBIDDEN)
    throw error
  }
  if (result.kind === 'incomplete') {
    throw new DomainError(ERROR_CODE.CONSULTATION_INCOMPLETE, { consultationId: result.consultationId, missing: result.missing })
  }
}

/** Only whoever is attending the consultation, unless the actor has queue:supervise. */
function attendingOnly({ actorId, canManage }: ActionContext): Prisma.QueueEntryWhereInput {
  return canManage ? {} : { attendingById: actorId }
}

/** Every status change the queue screen can make. Each one is a compare-and-swap. */
const ACTIONS: Record<QueueAction, ActionDefinition> = {
  [QUEUE_ACTION.CALL]: {
    from: [WAITING],
    to: CALLED,
    data: ({ now, actorId }) => ({ calledAt: now, calledById: actorId }),
    ownerOf: (entry) => entry.calledById,
  },
  [QUEUE_ACTION.RETURN]: {
    from: [CALLED],
    to: WAITING,
    data: () => ({ calledAt: null, calledById: null }),
  },
  [QUEUE_ACTION.START]: {
    from: [WAITING, CALLED],
    to: IN_CONSULTATION,
    data: ({ now, actorId }) => ({ startedAt: now, startedById: actorId, attendingById: actorId }),
    ownerOf: (entry) => entry.startedById,
    before: requireLivePatient,
    // One visit per entry: starting again after «Devolver a la cola» reopens the cancelled one.
    // Its consultation draft is created now (or the existing one kept), so nothing typed in it
    // depends on a first save.
    after: async ({ tx, audit, entry }) => {
      const existing = await tx.visit.findUnique({ where: { queueEntryId: entry.id } })
      if (existing) await auditedReactivate(tx, audit, 'Visit', existing.id)
      const visit = existing ?? (await auditedCreate(tx, audit, 'Visit', { patientId: entry.patientId, queueEntryId: entry.id }))
      await ensureVisitDraftInTx(tx, audit.actor, {
        id: visit.id,
        patientId: entry.patientId,
        reasons: withEmergencyReason(entry.reasons, entry.isEmergency),
      })
    },
  },
  [QUEUE_ACTION.RELEASE]: {
    from: [IN_CONSULTATION],
    to: WAITING,
    data: () => ({ startedAt: null, startedById: null, attendingById: null, calledAt: null, calledById: null }),
    // Only whoever is attending it (or a supervisor) may undo it. Checked in the swap itself, so
    // a stale screen can't release a consultation someone else took over meanwhile.
    guard: attendingOnly,
    // The visit is cancelled; its consultation draft stays as it is and continues when it restarts.
    after: async ({ tx, audit, entry }) => {
      const visit = await tx.visit.findUnique({ where: { queueEntryId: entry.id } })
      if (visit) await auditedDeactivate(tx, audit, 'Visit', visit.id)
    },
  },
  [QUEUE_ACTION.FINISH]: {
    from: [IN_CONSULTATION],
    to: DONE,
    data: ({ now }) => ({ closedAt: now }),
    allowPastDay: true,
    // Another vet takes the consultation over first («Tomar la consulta»), so the bitácora shows
    // who was attending when it was closed.
    guard: attendingOnly,
    // Attended = consultation closed: the visit's draft closes in the same transaction, or, with
    // required fields blank, nothing happens and the blank fields are returned.
    after: async ({ tx, audit, entry }) => {
      const visit = await tx.visit.findUnique({ where: { queueEntryId: entry.id } })
      if (!visit) return
      await closeVisitConsultation(tx, audit, visit.id)
      await auditedUpdate(tx, audit, 'Visit', visit.id, { status: VisitStatus.COMPLETED })
    },
  },
  [QUEUE_ACTION.TAKE_OVER]: {
    // Hand-off: the status stays, only who is attending changes. Open to any vet, because the one
    // who started may have left; the bitácora records the change of hands.
    from: [IN_CONSULTATION],
    to: IN_CONSULTATION,
    data: ({ actorId }) => ({ attendingById: actorId }),
    allowPastDay: true,
    ownerOf: (entry) => entry.attendingById,
  },
  [QUEUE_ACTION.REOPEN]: {
    // A consultation marked as attended too early. Same day only; whoever reopens it attends it.
    from: [DONE],
    to: IN_CONSULTATION,
    data: ({ actorId }) => ({ closedAt: null, attendingById: actorId }),
    ownerOf: (entry) => entry.attendingById,
    before: requireLivePatient,
    after: async ({ tx, audit, entry }) => {
      const visit = await tx.visit.findUnique({ where: { queueEntryId: entry.id } })
      if (visit) await auditedUpdate(tx, audit, 'Visit', visit.id, { status: VisitStatus.IN_PROGRESS })
    },
  },
  [QUEUE_ACTION.NO_SHOW]: {
    from: [WAITING, CALLED],
    to: NO_SHOW,
    data: ({ now }) => ({ closedAt: now, noShowAuto: false }),
  },
  [QUEUE_ACTION.REINSTATE]: {
    from: [NO_SHOW],
    to: WAITING,
    // sortKey and the emergency flag are untouched: it returns to its original place.
    data: () => ({ closedAt: null, noShowAuto: false, calledAt: null, calledById: null }),
    before: requireLivePatient,
  },
  [QUEUE_ACTION.CANCEL]: {
    from: [WAITING, CALLED],
    to: CANCELLED,
    data: ({ now }) => ({ closedAt: now }),
  },
  [QUEUE_ACTION.RESTORE]: {
    from: [CANCELLED],
    to: WAITING,
    data: () => ({ closedAt: null, cancelReason: null }),
    // «Restaurar paciente» reactivates the patient itself before re-queuing; this only blocks
    // restoring a single turn of a patient that is still deleted.
    before: requireLivePatient,
  },
}

function isToday(entry: { clinicDay: { date: Date } }, now: Date) {
  return entry.clinicDay.date.toISOString().slice(0, 10) === clinicToday(now)
}

/** Actions after which the user lands on the expediente. */
const RECORD_ACTIONS: ReadonlySet<QueueAction> = new Set([QUEUE_ACTION.START, QUEUE_ACTION.TAKE_OVER, QUEUE_ACTION.REOPEN])

function resultFor(entry: EntryWithRelations, action: QueueAction): QueueActionResult {
  const view = toEntryView(entry)
  if (RECORD_ACTIONS.has(action) && view.visitId) {
    return { entry: view, href: ROUTES.patientRecord(view.patient.id, { visitId: view.visitId }) }
  }
  return { entry: view }
}

/** Day-locked list of today's WAITING + CALLED entries in display order. */
async function lockedWaitingList(tx: AuditTx, now: Date) {
  const day = await queueRepository.lockClinicDay(tx, clinicToday(now))
  const entries = await queueRepository.findDayEntries(tx, day.id)
  return entries.filter((entry) => WAITING_LIST_STATUSES.includes(entry.status))
}

export const queueService = {
  async getEntry(id: string) {
    const entry = await queueRepository.findById(prisma, id)
    if (!entry) throw new DomainError(ERROR_CODE.NOT_FOUND)
    return entry
  },

  /** The patient was registered together with this entry (no earlier visits, created moments before). */
  async isFirstEntry(entry: { id: string; patientId: string; arrivedAt: Date; patient: { createdAt: Date } }) {
    const earlier = await prisma.queueEntry.count({
      where: { patientId: entry.patientId, arrivedAt: { lt: entry.arrivedAt }, id: { not: entry.id } },
    })
    return earlier === 0 && entry.arrivedAt.getTime() - entry.patient.createdAt.getTime() < 60_000
  },

  /** Today's active entries for a patient (duplicate warning on the attach screen). */
  async activeEntriesToday(patientId: string, now: Date = new Date()) {
    const entries = await prisma.queueEntry.findMany({
      where: {
        patientId,
        status: { in: [...ACTIVE_STATUSES] },
        clinicDay: { date: dateOnly(clinicToday(now)) },
      },
      select: { id: true, turnNumber: true, status: true, arrivedAt: true },
      orderBy: { turnNumber: 'asc' },
    })
    return entries.map((entry) => ({ ...entry, arrivedAt: entry.arrivedAt.toISOString() }))
  },

  /**
   * Lazy end-of-day: earlier days' waiting entries become automatic no-shows.
   * Run after responses (not on every poll's critical path); reads filter by today anyway.
   */
  closePastDays(now: Date = new Date()) {
    // System action with no actor: the sweep writes its own bitácora rows.
    return transaction((tx) => queueRepository.closePastDays(tx, clinicToday(now)))
  },

  /** Everything the queue screen shows, grouped by status, in display order. */
  async snapshot(now: Date = new Date()): Promise<QueueSnapshot> {
    const clinicDate = clinicToday(now)
    const today = dateOnly(clinicDate)
    // Polled every few seconds: both reads start together, with no lookup of the clinic day first.
    const [entries, openFromPreviousDays] = await Promise.all([
      queueRepository.findDayEntriesByDate(prisma, today),
      queueRepository.findOpenFromPreviousDays(prisma, today),
    ])

    // «2.ª vez hoy»: rank each entry among the pet's entries today, by turn.
    const timesToday = new Map<string, number>()
    const seen = new Map<string, number>()
    for (const entry of [...entries].sort((a, b) => a.turnNumber - b.turnNumber)) {
      const count = (seen.get(entry.patientId) ?? 0) + 1
      seen.set(entry.patientId, count)
      timesToday.set(entry.id, count)
    }

    const view = (entry: EntryWithRelations) => toEntryView(entry, { timesToday: timesToday.get(entry.id) })
    const byStatus = (statuses: readonly QueueStatus[]) =>
      entries.filter((entry) => statuses.includes(entry.status)).map(view)
    const byTurn = (list: QueueEntryView[]) => [...list].sort((a, b) => a.turnNumber - b.turnNumber)

    return {
      clinicDate,
      serverNow: now.toISOString(),
      waiting: byStatus(WAITING_LIST_STATUSES),
      inConsultation: byTurn(byStatus([IN_CONSULTATION])),
      noShow: byTurn(byStatus([NO_SHOW])),
      done: byTurn(byStatus([DONE])),
      cancelled: byTurn(byStatus([CANCELLED])),
      openFromPreviousDays: openFromPreviousDays.map((entry) => toEntryView(entry)),
    }
  },

  /**
   * Applies a status change. A resend that finds the entry already in the target
   * status succeeds (lost response on cellular); any other mismatch is
   * `INVALID_TRANSITION` with the current status.
   */
  async act(
    id: string,
    action: QueueAction,
    audit: AuditContext,
    options: { cancelReason?: QueueCancelReason; canManage?: boolean } = {},
    now: Date = new Date(),
  ): Promise<QueueActionResult> {
    const definition = ACTIONS[action]
    const actorId = audit.actor.id
    return runAudited(async (tx) => {
      const entry = await queueRepository.findById(tx, id)
      if (!entry) throw new DomainError(ERROR_CODE.NOT_FOUND)
      if (!definition.allowPastDay && !isToday(entry, now)) throw new DomainError(ERROR_CODE.NOT_TODAY)

      const ctx: ActionContext = { tx, audit, entry, actorId, now, canManage: options.canManage ?? false }
      await definition.before?.(ctx)
      // Status changes that affect the order (restore, reinstate…) serialize on the day lock.
      if (isToday(entry, now)) await queueRepository.lockClinicDay(tx, clinicToday(now))

      const data = definition.data(ctx)
      if (action === QUEUE_ACTION.CANCEL) {
        data.cancelReason = options.cancelReason ?? QueueCancelReason.REGISTERED_BY_MISTAKE
      }
      const changed = await queueEntryAudit.transition(
        tx,
        audit,
        id,
        definition.from,
        { status: definition.to, ...data },
        definition.guard?.(ctx),
      )
      if (changed === 0) {
        const current = (await queueRepository.findById(tx, id))!
        if (definition.from.includes(current.status)) throw new DomainError(ERROR_CODE.FORBIDDEN)
        if (current.status === definition.to) {
          const owner = definition.ownerOf?.(current)
          if (owner === undefined || owner === actorId) return resultFor(current, action)
          throw new DomainError(ERROR_CODE.TAKEN_BY_OTHER, { status: current.status })
        }
        throw new DomainError(ERROR_CODE.INVALID_TRANSITION, { status: current.status })
      }

      await definition.after?.(ctx)
      return resultFor((await queueRepository.findById(tx, id))!, action)
    })
  },

  /**
   * «Llamar siguiente»: calls the first WAITING entry, but only if it is the one the
   * user saw. Otherwise 409 with the new head — never substitute someone silently.
   */
  async callNext(expectedEntryId: string, audit: AuditContext, now: Date = new Date()): Promise<QueueActionResult> {
    const actorId = audit.actor.id
    return runAudited(async (tx) => {
      const list = await lockedWaitingList(tx, now)
      // A resend after a lost response: this user already called the expected entry.
      const expected = list.find((entry) => entry.id === expectedEntryId)
      if (expected?.status === CALLED && expected.calledById === actorId) return { entry: toEntryView(expected) }

      const head = list.find((entry) => entry.status === WAITING)
      if (!head) throw new DomainError(ERROR_CODE.QUEUE_EMPTY)
      if (head.id !== expectedEntryId) {
        throw new DomainError(ERROR_CODE.QUEUE_HEAD_CHANGED, { head: toEntryView(head) })
      }
      const changed = await queueEntryAudit.transition(tx, audit, head.id, [WAITING], {
        status: CALLED,
        calledAt: now,
        calledById: actorId,
      })
      // Impossible under the day lock; fail loudly rather than report a call that didn't happen.
      if (changed !== 1) throw new Error(`call-next: expected 1 row, changed ${changed}`)
      return { entry: toEntryView((await queueRepository.findById(tx, head.id))!) }
    })
  },

  /**
   * Subir / Bajar swap with the neighbour in the same group (emergencies stay
   * above everyone else); Pasar al frente goes before the group's first entry.
   */
  async move(
    id: string,
    direction: MoveDirection,
    expectedNeighborId: string | undefined,
    audit: AuditContext,
    now: Date = new Date(),
  ): Promise<QueueActionResult> {
    return runAudited(async (tx) => {
      const list = await lockedWaitingList(tx, now)
      const entry = list.find((candidate) => candidate.id === id)
      if (!entry) throw new DomainError(ERROR_CODE.QUEUE_ORDER_CHANGED)
      const group = list.filter((candidate) => candidate.isEmergency === entry.isEmergency)
      const index = group.findIndex((candidate) => candidate.id === id)

      if (direction === MOVE_DIRECTION.TOP) {
        if (index > 0) await queueEntryAudit.update(tx, audit, id, { sortKey: group[0].sortKey - 1 })
      } else {
        const neighbor = group[direction === MOVE_DIRECTION.UP ? index - 1 : index + 1]
        if (!neighbor || (expectedNeighborId !== undefined && neighbor.id !== expectedNeighborId)) {
          throw new DomainError(ERROR_CODE.QUEUE_ORDER_CHANGED)
        }
        // Keys can tie (turn number breaks the tie); nudge past the neighbour instead of swapping equal keys.
        const [mine, theirs] =
          entry.sortKey === neighbor.sortKey
            ? direction === MOVE_DIRECTION.UP
              ? [neighbor.sortKey - 1, neighbor.sortKey]
              : [neighbor.sortKey + 1, neighbor.sortKey]
            : [neighbor.sortKey, entry.sortKey]
        await queueEntryAudit.update(tx, audit, id, { sortKey: mine })
        await queueEntryAudit.update(tx, audit, neighbor.id, { sortKey: theirs })
      }
      return { entry: toEntryView((await queueRepository.findById(tx, id))!) }
    })
  },

  /** «Marcar / Quitar emergencia». sortKey is untouched, so «Quitar» returns it to its arrival place. */
  async setEmergency(id: string, isEmergency: boolean, audit: AuditContext, now: Date = new Date()) {
    return runAudited(async (tx) => {
      await queueRepository.lockClinicDay(tx, clinicToday(now))
      const entry = await queueRepository.findById(tx, id)
      if (!entry) throw new DomainError(ERROR_CODE.NOT_FOUND)
      if (!isToday(entry, now)) throw new DomainError(ERROR_CODE.NOT_TODAY)
      if (!WAITING_LIST_STATUSES.includes(entry.status)) {
        throw new DomainError(ERROR_CODE.INVALID_TRANSITION, { status: entry.status })
      }
      if (entry.isEmergency !== isEmergency) {
        await queueEntryAudit.update(tx, audit, id, {
          isEmergency,
          reasons: withEmergencyReason(entry.reasons, isEmergency),
        })
      }
      return { entry: toEntryView((await queueRepository.findById(tx, id))!) }
    })
  },
}
