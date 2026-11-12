import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requirePagePermission } from '@/lib/auth/authorize'
import { ticketCopy } from '@/i18n/es/arrival'
import { DomainError } from '@/lib/errors'
import { queueService, toEntryView } from '@/modules/queue/service/queue.service'

import { Ticket } from '../../_components/Ticket'

export const metadata: Metadata = {
  title: ticketCopy.title,
}

/** Has its own URL so a reload or a lost response lands here, not on a second registration. */
export default async function TicketPage({ params }: PageProps<'/llegada/turno/[entradaId]'>) {
  await requirePagePermission('queue:manage')
  const { entradaId } = await params
  const entry = await queueService.getEntry(entradaId).catch((error: unknown) => {
    if (error instanceof DomainError) notFound()
    throw error
  })
  const isNewPatient = await queueService.isFirstEntry(entry)
  return <Ticket initialEntry={toEntryView(entry, { isNewPatient })} />
}
