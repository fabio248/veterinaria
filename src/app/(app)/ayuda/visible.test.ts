import { describe, expect, it } from 'vitest'

import { helpSections } from '@/i18n/es/help'
import { ROLE_DEFAULTS } from '@/lib/auth/permissions'
import type { PermissionKey } from '@/lib/auth/types'

import { helpForReader, isForReader } from './visible'

const reader = (permissions: readonly PermissionKey[]) => (permission: PermissionKey) =>
  permissions.includes(permission)

const admin = reader(ROLE_DEFAULTS.admin.permissions)
const vet = reader(ROLE_DEFAULTS.medico_veterinario.permissions)

const allText = (has: ReturnType<typeof reader>) => JSON.stringify(helpForReader(helpSections, has))

describe('isForReader', () => {
  it('shows ungated items to everyone', () => {
    expect(isForReader({}, reader([]))).toBe(true)
  })

  it('needs at least one of anyPermission', () => {
    expect(isForReader({ anyPermission: ['users:read', 'audit:read'] }, reader(['audit:read']))).toBe(true)
    expect(isForReader({ anyPermission: ['users:read'] }, reader(['patients:read']))).toBe(false)
  })

  it('hides items from readers with any nonePermission', () => {
    expect(isForReader({ nonePermission: ['queue:supervise'] }, reader(['queue:supervise']))).toBe(false)
    expect(isForReader({ nonePermission: ['queue:supervise'] }, reader(['queue:manage']))).toBe(true)
  })
})

describe('helpForReader', () => {
  it('gives administration every section', () => {
    expect(helpForReader(helpSections, admin).map((s) => s.id)).toEqual(helpSections.map((s) => s.id))
  })

  it('hides the administration section and admin tips from a médico veterinario', () => {
    const sections = helpForReader(helpSections, vet)
    expect(sections.map((s) => s.id)).not.toContain('administracion')
    expect(allText(vet)).not.toContain('Para administración')
    expect(allText(admin)).toContain('Para administración')
  })

  it('shows only one of the two release-a-consultation tips', () => {
    const general = 'pídeselo a ella o a la administración'
    const supervisor = 'atenciones que inició otra persona'
    expect(allText(vet)).toContain(general)
    expect(allText(vet)).not.toContain(supervisor)
    expect(allText(admin)).toContain(supervisor)
    expect(allText(admin)).not.toContain(general)
  })

  it('keeps only the admin steps a reader can use', () => {
    const auditOnly = helpForReader(helpSections, reader(['audit:read']))
    const adminSection = auditOnly.find((s) => s.id === 'administracion')
    expect(adminSection?.steps.map((s) => s.title)).toEqual(['Revisa la bitácora'])
  })

  it('leaves a reader with no permissions only the sign-in basics', () => {
    expect(helpForReader(helpSections, reader([])).map((s) => s.id)).toEqual(['primeros-pasos'])
  })
})
