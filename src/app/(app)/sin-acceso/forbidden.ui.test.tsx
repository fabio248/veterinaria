import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ROUTES } from '@/lib/routes'

import ForbiddenPage from './page'

describe('ForbiddenPage', () => {
  it('explains the missing permission and links back home', () => {
    render(<ForbiddenPage />)

    const region = screen.getByRole('region', { name: 'No tienes acceso a esta página' })
    expect(region).toContainElement(screen.getByRole('heading', { level: 1 }))
    expect(screen.getByText(/pídelo a la administración/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', ROUTES.home)
  })
})
