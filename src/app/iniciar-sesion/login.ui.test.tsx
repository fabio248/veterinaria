import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ROUTES } from '@/lib/routes'

import type { LoginFormState } from './types'

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getLoginPhoto: vi.fn(),
  login: vi.fn<(prev: LoginFormState, formData: FormData) => Promise<LoginFormState>>(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`)
  }),
}))

vi.mock('@/lib/auth/session', () => ({ getCurrentUser: mocks.getCurrentUser }))
// The real one calls the Unsplash API (server-only); null means the bundled photo.
vi.mock('@/lib/unsplash/login-photo', () => ({ getLoginPhoto: mocks.getLoginPhoto }))
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))
// The real action signs in through Better Auth; the page only needs its result.
vi.mock('./actions', () => ({ login: mocks.login }))
// Vite resolves a static image import to a bare URL; Next resolves it to StaticImageData.
vi.mock('@/components/auth/clinic-photo.webp', () => ({
  default: { src: '/clinic-photo.webp', width: 500, height: 888, blurDataURL: 'data:image/webp;base64,AA==' },
}))

const { default: LoginPage } = await import('./page')

function pageProps(searchParams: Record<string, string> = {}) {
  return { params: Promise.resolve({}), searchParams: Promise.resolve(searchParams) }
}

async function renderPage(searchParams?: Record<string, string>) {
  return render(await LoginPage(pageProps(searchParams)))
}

describe('LoginPage', () => {
  beforeEach(() => {
    mocks.getCurrentUser.mockReset().mockResolvedValue(null)
    mocks.getLoginPhoto.mockReset().mockResolvedValue(null)
    mocks.login.mockReset()
  })

  it('renders the form with the names the e2e setup relies on', async () => {
    await renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByLabelText('Correo electrónico')).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Contraseña', { exact: true })).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toHaveAttribute('type', 'submit')
    expect(screen.getByText(/¿Olvidaste tu contraseña\?/)).toBeInTheDocument()
  })

  it('shows the clinic photo as a decorative image and the brand as text', async () => {
    const { container } = await renderPage()

    const photo = container.querySelector('img')
    expect(photo).toHaveAttribute('alt', '')
    expect(photo?.getAttribute('src')).toContain('clinic-photo.webp')
    // alt="" keeps it out of the accessibility tree.
    expect(screen.queryByRole('img')).not.toBeInTheDocument()

    expect(screen.getByText('Clínica UES').closest('[data-surface="brand"]')).not.toBeNull()
    expect(screen.getByText('Llegadas, cola y consultas en un solo lugar.').closest('[data-surface="brand"]')).not.toBeNull()
  })

  it('hotlinks the Unsplash photo and credits its photographer and Unsplash', async () => {
    mocks.getLoginPhoto.mockResolvedValue({
      src: 'https://images.unsplash.com/photo-1606214174585-fe31582dc6ee?ixid=abc',
      photographer: 'Ana Pérez',
      photographerUrl: 'https://unsplash.com/@ana?utm_source=clinica_ues&utm_medium=referral',
      unsplashUrl: 'https://unsplash.com/?utm_source=clinica_ues&utm_medium=referral',
    })
    const { container } = await renderPage()

    const photo = container.querySelector('img')
    expect(photo).toHaveAttribute('alt', '')
    expect(photo?.getAttribute('src')).toMatch(/^https:\/\/images\.unsplash\.com\/photo-1606214174585-fe31582dc6ee\?.*w=\d+/)
    expect(screen.getByRole('link', { name: 'Ana Pérez' })).toHaveAttribute(
      'href',
      'https://unsplash.com/@ana?utm_source=clinica_ues&utm_medium=referral',
    )
    expect(screen.getByRole('link', { name: 'Unsplash' }).closest('p')).toHaveTextContent('Foto de Ana Pérez en Unsplash')
  })

  it('announces a failed sign-in and marks both fields invalid', async () => {
    mocks.login.mockResolvedValue({ error: 'Correo o contraseña incorrectos.', email: 'admin@example.com' })
    const user = userEvent.setup()
    await renderPage()

    await user.type(screen.getByLabelText('Correo electrónico'), 'admin@example.com')
    await user.type(screen.getByLabelText('Contraseña', { exact: true }), 'incorrecta-123')
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Correo o contraseña incorrectos.')
    for (const field of [screen.getByLabelText('Correo electrónico'), screen.getByLabelText('Contraseña', { exact: true })]) {
      expect(field).toHaveAttribute('aria-invalid', 'true')
      expect(field).toHaveAccessibleDescription(expect.stringContaining('Correo o contraseña incorrectos.'))
    }
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('admin@example.com')
  })

  it('sends a signed-in user home instead of showing the form', async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 'user-1' })

    await expect(LoginPage(pageProps())).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.redirect).toHaveBeenCalledWith(ROUTES.home)
  })

  it('confirms a password just created from an emailed link', async () => {
    await renderPage({ contrasena: 'lista' })

    expect(screen.getByRole('status')).toHaveTextContent('Tu contraseña quedó guardada')
  })

  it('shows no confirmation on a plain visit', async () => {
    await renderPage()

    expect(screen.queryByText(/Tu contraseña quedó guardada/)).not.toBeInTheDocument()
  })
})
