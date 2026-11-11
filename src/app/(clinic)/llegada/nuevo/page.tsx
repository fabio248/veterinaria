import type { Metadata } from 'next'

import { requirePageUser } from '@/lib/auth/current-user'
import { newPatientCopy } from '@/i18n/es/arrival'
import { personService } from '@/modules/people/service/person.service'

import { NewPatientForm } from '../_components/NewPatientForm'

export const metadata: Metadata = {
  title: newPatientCopy.title,
}

/** `?propietario=<personId>` links the new pet to an existing owner («Nueva mascota para …»). */
export default async function NewPatientPage({ searchParams }: PageProps<'/llegada/nuevo'>) {
  await requirePageUser()
  const { propietario } = await searchParams
  const ownerId = typeof propietario === 'string' ? propietario : null
  const linkedOwner = ownerId ? await personService.getSummary(ownerId) : null
  return <NewPatientForm initialOwner={linkedOwner} />
}
