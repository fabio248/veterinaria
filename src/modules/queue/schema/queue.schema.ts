import { z } from 'zod'

import {
  PatientSex,
  PatientSpecies,
  QueueCancelReason,
  QueueStatus,
  VisitReason,
} from '@/generated/prisma/enums'

/** Isomorphic: shared by route handlers and screens. */

export const QUEUE_ACTION = {
  CANCEL: 'cancel',
  RESTORE: 'restore',
} as const

export type QueueAction = (typeof QUEUE_ACTION)[keyof typeof QUEUE_ACTION]

export const queueActionSchema = z.enum(QUEUE_ACTION)

export const cancelEntrySchema = z.object({
  reason: z.enum(QueueCancelReason).optional(),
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
  /** ISO timestamp. */
  arrivedAt: string
  cancelReason: QueueCancelReason | null
  patient: {
    id: string
    name: string
    fileNumber: string
    species: PatientSpecies
    speciesOther: string | null
    sex: PatientSex
    /** Registered in this same arrival. */
    isNew: boolean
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
