import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LoginForm } from '@/app/iniciar-sesion/LoginForm'

import { LogoutForm } from './LogoutForm'

vi.mock('@/lib/auth/actions', () => ({ logout: vi.fn() }))
vi.mock('@/app/iniciar-sesion/actions', () => ({ login: vi.fn(async () => ({})) }))

function keepSomeState() {
  sessionStorage.setItem('arrival:search', 'María López 7678-9012')
  sessionStorage.setItem('arrival:query', 'kira')
  sessionStorage.setItem('queue:search', '?ver=atendidos')
  sessionStorage.setItem('queue:scroll', '{"search":"","y":640}')
  sessionStorage.setItem('request-key:attach:p1', '{}')
}

beforeEach(() => sessionStorage.clear())

describe('what a tab keeps for the user, on a shared computer', () => {
  it('«Cerrar sesión» forgets the «Llegada» search and the queue view (request keys stay)', () => {
    keepSomeState()
    render(<LogoutForm />)
    fireEvent.submit(screen.getByRole('button', { name: 'Cerrar sesión' }).closest('form')!)
    for (const key of ['arrival:search', 'arrival:query', 'queue:search', 'queue:scroll']) {
      expect(sessionStorage.getItem(key)).toBeNull()
    }
    expect(sessionStorage.getItem('request-key:attach:p1')).toBe('{}')
  })

  it('signing in forgets them too, as a safety net', () => {
    keepSomeState()
    render(<LoginForm />)
    fireEvent.submit(screen.getByRole('button', { name: 'Iniciar sesión' }).closest('form')!)
    expect(sessionStorage.getItem('arrival:search')).toBeNull()
    expect(sessionStorage.getItem('queue:search')).toBeNull()
  })
})
