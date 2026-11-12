import { z } from 'zod'

import {
  PatientSex,
  PatientSpecies,
  QueueCancelReason,
  QueueStatus,
  VisitReason,
} from '@/generated/prisma/enums'

/** Isomorphic: shared by route handlers and screens. */

/** `POST /api/queue/entries/:id/:action` */
export const QUEUE_ACTION = {
  CALL: 'call',
  /** «Devolver a la cola» after a call: CALLED → WAITING, same place. */
  RETURN: 'return',
  START: 'start',
  /** Undo a mis-tapped «Iniciar atención»: IN_CONSULTATION → WAITING, its visit cancelled. */
  RELEASE: 'release',
  FINISH: 'finish',
  NO_SHOW: 'no-show',
  REINSTATE: 'reinstate',
  CANCEL: 'cancel',
  RESTORE: 'restore',
} as const

export type QueueAction = (typeof QUEUE_ACTION)[keyof typeof QUEUE_ACTION]

export const queueActionSchema = z.enum(QUEUE_ACTION)

export const queueActionBodySchema = z.object({
  /** Only for `cancel`. PATIENT_DELETED is set by «Eliminar paciente» only. */
  reason: z
    .enum(QueueCancelReason)
    .exclude([QueueCancelReason.PATIENT_DELETED])
    .optional(),
})

export const MOVE_DIRECTION = {
  UP: 'up',
  DOWN: 'down',
  TOP: 'top',
} as const

export type MoveDirection = (typeof MOVE_DIRECTION)[keyof typeof MOVE_DIRECTION]

export const moveEntrySchema = z.object({
  direction: z.enum(MOVE_DIRECTION),
  /** The neighbour the user saw (up/down): if the queue changed meanwhile, the move is refused. */
  expectedNeighborId: z.uuid().optional(),
})

export const callNextSchema = z.object({
  /** The head the user saw: never call someone else silently. */
  expectedEntryId: z.uuid(),
})

export const updateEntrySchema = z.object({
  isEmergency: z.boolean(),
})

/** Fields of today's visit captured at the door. */
export const visitFieldsSchema = z.object({
  /** One per user intent, reused on every retry. */
  clientRequestId: z.uuid(),
  reasons: z.array(z.enum(VisitReason)).max(6).default([]),
  note: z.string().trim().max(280).optional(),
  isEmergency: z.boolean().default(false),
})

export type QueueEntryView = {
  id: string
  turnNumber: number
  status: QueueStatus
  isEmergency: boolean
  reasons: VisitReason[]
  note: string | null
  /** ISO timestamps. */
  arrivedAt: string
  calledAt: string | null
  startedAt: string | null
  cancelReason: QueueCancelReason | null
  noShowAuto: boolean
  /** The consultation started from this entry, if any. */
  visitId: string | null
  /** 1 for the pet's first entry today, 2 for «2.ª vez hoy»… (snapshot only; 1 elsewhere). */
  timesToday: number
  patient: {
    id: string
    name: string
    fileNumber: string
    species: PatientSpecies
    speciesOther: string | null
    sex: PatientSex
    /** Registered in this same arrival. */
    isNew: boolean
    /** No visits or records yet: «Eliminar paciente (registro por error)» is allowed. */
    canDelete: boolean
  }
  owner: { id: string; displayName: string; phoneMasked: string | null }
  /** null when the owner brought it. */
  broughtBy: { id: string; displayName: string } | null
}

export type ArrivalResult = {
  entry: QueueEntryView
  /** True when this was a resend of an already-processed request. */
  replayed: boolean
}

export type QueueActionResult = {
  entry: QueueEntryView
  /** Where to go next (the expediente, after `start`). */
  href?: string
}

export type QueueSnapshot = {
  /** Clinic-local `YYYY-MM-DD`. */
  clinicDate: string
  /** Server clock, so wait times don't depend on the phone's clock. */
  serverNow: string
  /** WAITING + CALLED in display order. */
  waiting: QueueEntryView[]
  inConsultation: QueueEntryView[]
  noShow: QueueEntryView[]
  done: QueueEntryView[]
  cancelled: QueueEntryView[]
  openFromPreviousDays: QueueEntryView[]
}
