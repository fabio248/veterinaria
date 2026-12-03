import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PermissionKey } from '@/lib/auth/types'
import { emulateModalDialog } from '@/test/modal-dialog'

import type { ShellNavItem } from './nav'
import type { SidebarState } from './sidebar-cookie'

const navigation = vi.hoisted(() => ({ pathname: '/llegada' }))
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }))

const { buildShellNav } = await import('./nav')
const { ShellFrame } = await import('./ShellFrame')
const { ShellSidebar } = await import('./ShellSidebar')
const { ShellTabBar } = await import('./ShellTabBar')
const { ACCOUNT_MENU_ID, ShellAccountButton, ShellAccountPanel } = await import('./ShellAccount')

const USER = { name: 'Admin Dev', roleName: 'Administración' }
const COOKIE = 'vet_sidebar_user-1'
const everything = buildShellNav(() => true)
const clinicalOnly = buildShellNav((permission: PermissionKey) => !['users:read', 'audit:read', 'forms:manage'].includes(permission))

function renderSidebar({ state = 'expanded', items = everything }: { state?: SidebarState; items?: ShellNavItem[] } = {}) {
  return render(
    <ShellFrame initialSidebarState={state} sidebarCookieName={COOKIE}>
      <ShellSidebar items={items} user={USER} />
    </ShellFrame>,
  )
}

/**
 * The sidebar is `display: none` below the tablet breakpoint and jsdom doesn't evaluate media
 * queries, so its queries include hidden elements.
 */
const HIDDEN = { hidden: true } as const

/**
 * The toggle itself is `display: none` until the desktop breakpoint (tablets always get the rail),
 * so jsdom computes no accessible name for it: find it by its aria-expanded and check its label.
 */
function sidebarToggle() {
  return screen.getAllByRole('button', HIDDEN).find((button) => button.hasAttribute('aria-expanded'))!
}

function linkNames(container: HTMLElement) {
  return within(container)
    .getAllByRole('link', HIDDEN)
    .map((link) => link.textContent)
}

// jsdom has no <dialog> modal API or `inert`: emulated, including focus being blocked outside an
// open modal, so focus moved before the sheet has closed fails the tests.
let modal: ReturnType<typeof emulateModalDialog>
beforeEach(() => {
  modal = emulateModalDialog()
})

afterEach(() => {
  modal.restore()
  navigation.pathname = '/llegada'
  document.cookie = `${COOKIE}=; Max-Age=0; Path=/`
})

describe('buildShellNav', () => {
  it('adds Usuarios, Bitácora and Formularios only with users:read, audit:read and forms:manage', () => {
    expect(everything.map((item) => item.label)).toEqual(['Llegada', 'Cola', 'Expedientes', 'Usuarios', 'Bitácora', 'Formularios'])
    expect(clinicalOnly.map((item) => item.label)).toEqual(['Llegada', 'Cola', 'Expedientes'])
    expect(buildShellNav((permission) => permission === 'audit:read').map((item) => item.label)).toEqual([
      'Llegada',
      'Cola',
      'Bitácora',
    ])
  })

  it('adds «Expedientes» third, right after «Cola», only with patients:read, as a main destination', () => {
    const records = everything.find((item) => item.label === 'Expedientes')
    expect(records).toEqual({ href: '/expedientes', label: 'Expedientes', icon: 'folder', group: 'main' })
    expect(buildShellNav((permission) => permission !== 'patients:read').map((item) => item.label)).not.toContain('Expedientes')
  })
})

describe('ShellSidebar', () => {
  it('toggles with aria-expanded and a matching label, and remembers the choice in the user cookie', async () => {
    const user = userEvent.setup()
    const { container } = renderSidebar()

    const toggle = sidebarToggle()
    expect(toggle).toHaveAttribute('aria-label', 'Contraer menú')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(container.querySelector('[data-sidebar]')).toHaveAttribute('data-sidebar', 'expanded')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-label', 'Expandir menú')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(container.querySelector('[data-sidebar]')).toHaveAttribute('data-sidebar', 'collapsed')
    expect(document.cookie).toContain(`${COOKIE}=collapsed`)

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(document.cookie).toContain(`${COOKIE}=expanded`)
  })

  it('starts in the state read from the cookie on the server', () => {
    renderSidebar({ state: 'collapsed' })
    expect(sidebarToggle()).toHaveAttribute('aria-label', 'Expandir menú')
    expect(sidebarToggle()).toHaveAttribute('aria-expanded', 'false')
  })

  it('keeps an accessible name and a tooltip on every link, whatever the saved state', () => {
    // Tablets always show the icon rail, even when the saved state is «expanded».
    for (const state of ['collapsed', 'expanded'] as const) {
      const { unmount } = renderSidebar({ state })
      const nav = screen.getByRole('navigation', { name: 'Navegación principal', ...HIDDEN })
      for (const name of ['Llegada', 'Cola', 'Usuarios', 'Bitácora']) {
        expect(within(nav).getByRole('link', { name, ...HIDDEN })).toHaveAttribute('title', name)
      }
      unmount()
    }
  })

  it('shows the administration destinations only when the user may open them', () => {
    const { unmount } = renderSidebar({ items: clinicalOnly })
    const nav = screen.getByRole('navigation', { name: 'Navegación principal', ...HIDDEN })
    expect(linkNames(nav)).toEqual(['Llegada', 'Cola', 'Expedientes'])
    expect(screen.queryByRole('list', { name: 'Administración', ...HIDDEN })).not.toBeInTheDocument()
    unmount()

    renderSidebar()
    expect(screen.getByRole('list', { name: 'Administración', ...HIDDEN })).toBeInTheDocument()
    expect(linkNames(screen.getByRole('navigation', { name: 'Navegación principal', ...HIDDEN }))).toEqual([
      'Llegada',
      'Cola',
      'Expedientes',
      'Usuarios',
      'Bitácora',
      'Formularios',
    ])
  })

  it('marks the current destination, including on nested routes', () => {
    navigation.pathname = '/administracion/usuarios/123'
    renderSidebar()
    expect(screen.getByRole('link', { name: 'Usuarios', ...HIDDEN })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Llegada', ...HIDDEN })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Bitácora', ...HIDDEN })).not.toHaveAttribute('aria-current')
  })

  it('opens the account menu from the avatar', () => {
    renderSidebar()
    expect(screen.getByRole('button', { name: 'Cuenta de Admin Dev', ...HIDDEN })).toHaveAttribute('popovertarget', 'shell-account-menu')
  })
})

describe('ShellTabBar', () => {
  const account = <button type="button">Cerrar sesión</button>

  it('shows the main tabs and a «Más» tab, with the current tab marked', () => {
    navigation.pathname = '/cola/historial'
    render(<ShellTabBar items={everything} account={account} />)
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
    // «Expedientes» fits as a fourth bottom tab next to «Más» (one equal column each).
    expect(linkNames(nav)).toEqual(['Llegada', 'Cola', 'Expedientes'])
    expect(within(nav).getByRole('link', { name: 'Cola' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('button', { name: 'Más' })).toHaveAttribute('aria-expanded', 'false')
    expect(within(nav).getByRole('button', { name: 'Más' })).not.toHaveAccessibleDescription()
  })

  it('tells screen readers when «Más» holds the current page, keeping its name', () => {
    navigation.pathname = '/administracion/usuarios/123'
    render(<ShellTabBar items={everything} account={account} />)
    const more = screen.getByRole('button', { name: 'Más' })
    expect(more).toHaveAccessibleDescription('Página actual: Usuarios')
    expect(screen.getByRole('link', { name: 'Llegada' })).not.toHaveAttribute('aria-current')
  })

  it('opens the «Más» sheet with the other destinations and the account; Escape closes it and focus returns', async () => {
    const user = userEvent.setup()
    navigation.pathname = '/administracion/bitacora'
    render(<ShellTabBar items={everything} account={account} />)

    const more = screen.getByRole('button', { name: 'Más' })
    await user.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')

    const sheet = screen.getByRole('dialog', { name: 'Más' })
    const destinations = within(sheet).getByRole('navigation', { name: 'Administración' })
    expect(linkNames(destinations)).toEqual(['Usuarios', 'Bitácora', 'Formularios'])
    expect(within(destinations).getByRole('link', { name: 'Bitácora' })).toHaveAttribute('aria-current', 'page')
    expect(within(sheet).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()

    expect(more).not.toHaveFocus()
    modal.trackFocus(more, 'Más')
    // The browser turns Escape on a modal <dialog> into a `cancel` event.
    fireEvent(sheet, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog', { name: 'Más' })).not.toBeInTheDocument()
    expect(more).toHaveAttribute('aria-expanded', 'false')
    // Focus returns only after the sheet has closed (before that «Más» is inert).
    expect(modal.log.slice(-2)).toEqual(['close', 'focus Más'])
    expect(more).toHaveFocus()
  })

  it('closes from the close button too, returning focus to «Más»', async () => {
    const user = userEvent.setup()
    render(<ShellTabBar items={everything} account={account} />)
    const more = screen.getByRole('button', { name: 'Más' })
    await user.click(more)
    expect(more).not.toHaveFocus()
    modal.trackFocus(more, 'Más')
    await user.click(within(screen.getByRole('dialog', { name: 'Más' })).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(modal.log.slice(-2)).toEqual(['close', 'focus Más'])
    expect(more).toHaveFocus()
  })

  it('lists no administration destinations without the permissions, but keeps the account', async () => {
    const user = userEvent.setup()
    render(<ShellTabBar items={clinicalOnly} account={account} />)
    await user.click(screen.getByRole('button', { name: 'Más' }))
    const sheet = screen.getByRole('dialog', { name: 'Más' })
    expect(within(sheet).queryByRole('navigation')).not.toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })
})

// jsdom has no popover API: the browser's part (showing, `:popover-open`, hidePopover) is stubbed.
describe('ShellAccountPanel', () => {
  function renderMenu() {
    render(
      <>
        <ShellAccountButton name="Admin Dev" />
        <ShellAccountPanel>
          <button type="button">Claro</button>
          <button type="button">Cerrar sesión</button>
          <a href="/cuenta/contrasena">Cambiar contraseña</a>
        </ShellAccountPanel>
        <button type="button">Después</button>
      </>,
    )
    const panel = document.getElementById(ACCOUNT_MENU_ID)!
    const state = { open: false }
    panel.matches = (selector: string) => (selector === ':popover-open' ? state.open : Element.prototype.matches.call(panel, selector))
    panel.hidePopover = vi.fn(() => {
      state.open = false
    })
    const open = () => {
      state.open = true
      // jsdom can't show a popover and won't focus inside a closed one: drop the attribute instead.
      panel.removeAttribute('popover')
      fireEvent(panel, Object.assign(new Event('toggle'), { newState: 'open', oldState: 'closed' }))
    }
    return { panel, open }
  }

  it('moves focus to its first control when it opens', () => {
    const { open } = renderMenu()
    screen.getByRole('button', { name: 'Cuenta de Admin Dev' }).focus()
    open()
    expect(screen.getByRole('button', { name: 'Claro', ...HIDDEN })).toHaveFocus()
  })

  it('closes when a link in it is followed', () => {
    const { panel, open } = renderMenu()
    open()
    fireEvent.click(screen.getByRole('link', { name: 'Cambiar contraseña', ...HIDDEN }))
    expect(panel.hidePopover).toHaveBeenCalledOnce()
  })

  it('closes when Tab leaves it, without trapping focus', async () => {
    const user = userEvent.setup()
    const { panel, open } = renderMenu()
    open()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Cerrar sesión', ...HIDDEN })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('link', { name: 'Cambiar contraseña', ...HIDDEN })).toHaveFocus()
    expect(panel.hidePopover).not.toHaveBeenCalled()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Después' })).toHaveFocus()
    expect(panel.hidePopover).toHaveBeenCalledOnce()
  })

  it('leaves a click on the avatar to the browser, which toggles it closed', () => {
    const { panel, open } = renderMenu()
    open()
    screen.getByRole('button', { name: 'Cuenta de Admin Dev' }).focus()
    expect(panel.hidePopover).not.toHaveBeenCalled()
  })
})
