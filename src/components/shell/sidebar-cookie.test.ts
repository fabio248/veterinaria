import { describe, expect, it } from 'vitest'

import { parseSidebarState, serializeSidebarCookie, sidebarCookieName } from './sidebar-cookie'

describe('sidebar cookie', () => {
  it('scopes the cookie name to the user and keeps it a valid cookie name', () => {
    expect(sidebarCookieName('u_123-abc')).toBe('vet_sidebar_u_123-abc')
    expect(sidebarCookieName('a;b=c d')).toBe('vet_sidebar_abcd')
    expect(sidebarCookieName('one')).not.toBe(sidebarCookieName('two'))
  })

  it('reads only «collapsed» as collapsed; a missing or unknown value is expanded', () => {
    expect(parseSidebarState('collapsed')).toBe('collapsed')
    expect(parseSidebarState('expanded')).toBe('expanded')
    expect(parseSidebarState(undefined)).toBe('expanded')
    expect(parseSidebarState('1')).toBe('expanded')
  })

  it('serializes a site-wide, long-lived, same-site cookie', () => {
    expect(serializeSidebarCookie('vet_sidebar_u1', 'collapsed', false)).toBe(
      'vet_sidebar_u1=collapsed; Path=/; Max-Age=31536000; SameSite=Lax',
    )
    expect(serializeSidebarCookie('vet_sidebar_u1', 'expanded', true)).toMatch(/; Secure$/)
  })
})
