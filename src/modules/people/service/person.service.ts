import 'server-only'

import { auditedCreate } from '@/lib/audit/audited'
import type { AuditContext, AuditedCreateData, AuditTx } from '@/lib/audit/types'
import { isUniqueViolation } from '@/lib/db-errors'
import { DomainError, ERROR_CODE } from '@/lib/errors'
import { prisma } from '@/lib/prisma'
import { normalizeText, tidyText } from '@/lib/text/normalize'

import { canonicalDui } from '../dui'
import { canonicalPhone, maskPhone } from '../phone'
import { personRepository } from '../repository/person.repository'
import { createPersonSchema, type CreatePersonInput } from '../schema/person.schema'

/** Canonical column values for a new person; throws DomainError on invalid DUI/phone. */
export function toPersonData(input: CreatePersonInput): AuditedCreateData<'Person'> {
  const parsed = createPersonSchema.parse(input)
  const firstNames = tidyText(parsed.firstNames)
  const lastNames = tidyText(parsed.lastNames)

  let dui: string | null = null
  if (parsed.dui) {
    dui = canonicalDui(parsed.dui)
    if (dui === null) throw new DomainError(ERROR_CODE.DUI_INVALID)
  }

  let phone: string | null = null
  if (parsed.phone) {
    phone = canonicalPhone(parsed.phone)
    if (phone === null) throw new DomainError(ERROR_CODE.PHONE_INVALID)
  }

  return {
    firstNames,
    lastNames,
    nameNorm: normalizeText(`${firstNames} ${lastNames}`.trim()),
    dui,
    phone,
    email: parsed.email?.toLowerCase() ?? null,
    address: parsed.address ? tidyText(parsed.address) : null,
  }
}

export const personService = {
  /** Name and masked phone of a live person, or null (bad id, deleted). */
  async getSummary(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null
    const person = await prisma.person.findFirst({ where: { id, deletedAt: null } })
    if (!person) return null
    return {
      id: person.id,
      displayName: `${person.firstNames} ${person.lastNames}`.trim(),
      phoneMasked: person.phone ? maskPhone(person.phone) : null,
    }
  },

  /**
   * Creates a person. A DUI already on file is a hard conflict (`DUI_TAKEN` with the
   * existing person's id) so the caller can offer «Usar a …». Phone-based soft
   * duplicates are checked by `arrivalService.registerNewPatient` before calling this.
   * Runs inside the caller's audited transaction.
   */
  async create(tx: AuditTx, ctx: AuditContext, input: CreatePersonInput) {
    const data = toPersonData(input)
    if (data.dui) {
      const existing = await personRepository.findByDui(tx, data.dui)
      if (existing) throw new DomainError(ERROR_CODE.DUI_TAKEN, { personId: existing.id })
    }
    try {
      return await auditedCreate(tx, ctx, 'Person', data)
    } catch (error) {
      if (isUniqueViolation(error, 'dui')) throw new DomainError(ERROR_CODE.DUI_TAKEN)
      throw error
    }
  },
}
