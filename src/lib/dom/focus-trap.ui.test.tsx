import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'

import { useEscapeKey } from '@/hooks/useEscapeKey'
import { useFocusTrap } from '@/hooks/useFocusTrap'

import { focusFirst, tabStops } from './focus-trap'

function Trap({ active = true, children }: { active?: boolean; children: ReactNode }) {
  const focusTrap = useFocusTrap<HTMLDivElement>({ enabled: active })
  return (
    <div {...focusTrap} data-testid="trap">
      {children}
    </div>
  )
}

/** A button before and after the trap, so a Tab that escapes is visible. */
function Page({ active = true, children }: { active?: boolean; children: ReactNode }) {
  return (
    <>
      <button type="button">Antes</button>
      <Trap active={active}>{children}</Trap>
      <button type="button">Después</button>
    </>
  )
}

const button = (name: string) => screen.getByRole('button', { name })

describe('useFocusTrap', () => {
  it('wraps Tab from the last stop to the first, and Shift+Tab from the first to the last', async () => {
    const user = userEvent.setup()
    render(
      <Page>
        <button type="button">Primero</button>
        <button type="button">Último</button>
      </Page>,
    )
    button('Último').focus()
    await user.tab()
    expect(button('Primero')).toHaveFocus()
    await user.tab({ shift: true })
    expect(button('Último')).toHaveFocus()
  })

  it('leaves Tab alone between stops inside', async () => {
    const user = userEvent.setup()
    render(
      <Page>
        <button type="button">Primero</button>
        <button type="button">Último</button>
      </Page>,
    )
    button('Primero').focus()
    await user.tab()
    expect(button('Último')).toHaveFocus()
  })

  it('skips disabled, tabIndex -1, hidden and inert elements when finding the ends', async () => {
    const user = userEvent.setup()
    render(
      <Page>
        <button type="button" disabled>
          Deshabilitado
        </button>
        <button type="button">Primero</button>
        <button type="button">Último</button>
        <button type="button" tabIndex={-1}>
          Fuera del orden
        </button>
        <div hidden>
          <button type="button">Oculto</button>
        </div>
        <div inert>
          <button type="button">Inerte</button>
        </div>
      </Page>,
    )
    button('Último').focus()
    await user.tab()
    expect(button('Primero')).toHaveFocus()
    await user.tab({ shift: true })
    expect(button('Último')).toHaveFocus()
  })

  it('wraps from an element that is focusable only by script, like a heading', async () => {
    const user = userEvent.setup()
    render(
      <Page>
        <h2 tabIndex={-1}>Turno 4 · Luna</h2>
        <button type="button">Primero</button>
        <button type="button">Último</button>
      </Page>,
    )
    screen.getByRole('heading').focus()
    await user.tab({ shift: true })
    expect(button('Último')).toHaveFocus()
  })

  it('treats a radio group as one stop (the checked radio)', async () => {
    const user = userEvent.setup()
    render(
      <Page>
        <button type="button">Cerrar</button>
        <input type="radio" name="orden" aria-label="Nombre (A–Z)" />
        <input type="radio" name="orden" aria-label="Nombre (Z–A)" defaultChecked />
        <input type="radio" name="orden" aria-label="Fecha" />
      </Page>,
    )
    expect(tabStops(screen.getByTestId('trap')).map((el) => el.getAttribute('aria-label') ?? el.textContent)).toEqual([
      'Cerrar',
      'Nombre (Z–A)',
    ])
    screen.getByRole('radio', { name: 'Nombre (Z–A)' }).focus()
    await user.tab()
    expect(button('Cerrar')).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('radio', { name: 'Nombre (Z–A)' })).toHaveFocus()
  })

  it('keeps focus in place when there is nothing to tab to', async () => {
    const user = userEvent.setup()
    render(
      <Page>
        <h2 tabIndex={-1}>Sin acciones</h2>
      </Page>,
    )
    screen.getByRole('heading').focus()
    await user.tab()
    expect(screen.getByRole('heading')).toHaveFocus()
  })

  it('does nothing while inactive', async () => {
    const user = userEvent.setup()
    render(
      <Page active={false}>
        <button type="button">Primero</button>
        <button type="button">Último</button>
      </Page>,
    )
    button('Último').focus()
    await user.tab()
    expect(button('Después')).toHaveFocus()
  })
})

type RefTo<T> = { current: T | null }

function PopupContent({
  onClose,
  openerRef,
  cancelRef,
  initial,
}: {
  onClose: () => void
  openerRef: RefTo<HTMLButtonElement>
  cancelRef: RefTo<HTMLButtonElement>
  initial: boolean
}) {
  const focusTrap = useFocusTrap<HTMLDivElement>({ initialFocusRef: initial ? cancelRef : undefined, returnFocusRef: openerRef })
  return (
    <div {...focusTrap} role="dialog" aria-label="Opciones">
      <button type="button" onClick={onClose}>
        Cerrar
      </button>
      <button ref={cancelRef} type="button">
        Cancelar
      </button>
    </div>
  )
}

function Popup({ initial = false }: { initial?: boolean }) {
  const [open, setOpen] = useState(false)
  const openerRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={openerRef} type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      {open ? <PopupContent onClose={() => setOpen(false)} openerRef={openerRef} cancelRef={cancelRef} initial={initial} /> : null}
    </>
  )
}

describe('useFocusTrap on mount and unmount', () => {
  it('moves focus to the first stop when it mounts and back to the opener when it unmounts', async () => {
    const user = userEvent.setup()
    render(<Popup />)
    await user.click(button('Abrir'))
    expect(button('Cerrar')).toHaveFocus()
    await user.click(button('Cerrar'))
    expect(button('Abrir')).toHaveFocus()
  })

  it('focuses initialFocusRef instead when given', async () => {
    const user = userEvent.setup()
    render(<Popup initial />)
    await user.click(button('Abrir'))
    expect(button('Cancelar')).toHaveFocus()
  })
})

/** A popup with its own trigger inside, so popups can nest: «Abrir <name>» opens <name>. */
function NestedPopup({ name, children, restoreFocus }: { name: string; children?: ReactNode; restoreFocus?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir {name}
      </button>
      {open ? (
        <PopupLayer name={name} onClose={() => setOpen(false)} restoreFocus={restoreFocus}>
          {children}
        </PopupLayer>
      ) : null}
    </>
  )
}

function PopupLayer({
  name,
  onClose,
  restoreFocus,
  children,
}: {
  name: string
  onClose: () => void
  restoreFocus?: boolean
  children?: ReactNode
}) {
  const focusTrap = useFocusTrap<HTMLDivElement>({ onEscape: onClose, restoreFocus })
  return (
    <div {...focusTrap} role="dialog" aria-label={name}>
      <button type="button">Dentro de {name}</button>
      {children}
    </div>
  )
}

describe('useFocusTrap Escape', () => {
  it('closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    render(<NestedPopup name="Opciones" />)
    await user.click(button('Abrir Opciones'))
    expect(button('Dentro de Opciones')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button('Abrir Opciones')).toHaveFocus()
  })

  it('closes nested popups one at a time, innermost first, returning focus to each trigger', async () => {
    const user = userEvent.setup()
    render(
      <NestedPopup name="Externo">
        <NestedPopup name="Interno" />
      </NestedPopup>,
    )
    await user.click(button('Abrir Externo'))
    await user.click(button('Abrir Interno'))
    expect(button('Dentro de Interno')).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Interno' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Externo' })).toBeInTheDocument()
    expect(button('Abrir Interno')).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button('Abrir Externo')).toHaveFocus()
  })

  it('leaves an Escape from a native dialog or popover nested inside it to the browser', async () => {
    const user = userEvent.setup()
    render(
      <NestedPopup name="Externo">
        <dialog open>
          <button type="button">En el diálogo nativo</button>
        </dialog>
      </NestedPopup>,
    )
    await user.click(button('Abrir Externo'))
    button('En el diálogo nativo').focus()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Externo' })).toBeInTheDocument()
  })

  it('leaves focus alone on close with restoreFocus off', async () => {
    const user = userEvent.setup()
    render(<NestedPopup name="Opciones" restoreFocus={false} />)
    await user.click(button('Abrir Opciones'))
    await user.keyboard('{Escape}')
    expect(button('Abrir Opciones')).not.toHaveFocus()
  })
})

function PanelWithPopup() {
  const [panelOpen, setPanelOpen] = useState(true)
  useEscapeKey(panelOpen, () => setPanelOpen(false))
  return panelOpen ? (
    <section aria-label="Panel">
      <NestedPopup name="Menú" />
    </section>
  ) : null
}

describe('useEscapeKey with popups', () => {
  it('closes a page panel on Escape from anywhere, even with focus on the body', async () => {
    const user = userEvent.setup()
    render(<PanelWithPopup />)
    ;(document.activeElement as HTMLElement | null)?.blur()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Panel' })).not.toBeInTheDocument()
  })

  it('leaves an Escape meant for a popup on top: only the popup closes', async () => {
    const user = userEvent.setup()
    render(<PanelWithPopup />)
    await user.click(button('Abrir Menú'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Panel' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Panel' })).not.toBeInTheDocument()
  })

  it('leaves an Escape alone while a native dialog is open', async () => {
    const user = userEvent.setup()
    render(
      <>
        <PanelWithPopup />
        <dialog open aria-label="Nativo" />
      </>,
    )
    ;(document.activeElement as HTMLElement | null)?.blur()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('region', { name: 'Panel' })).toBeInTheDocument()
  })
})

describe('focusFirst', () => {
  it('focuses the first tab stop, or the container when there is none', () => {
    const { rerender } = render(
      <div data-testid="box" tabIndex={-1}>
        <button type="button" disabled>
          No
        </button>
        <button type="button">Sí</button>
      </div>,
    )
    expect(focusFirst(screen.getByTestId('box'))).toBe(button('Sí'))
    expect(button('Sí')).toHaveFocus()

    rerender(<div data-testid="box" tabIndex={-1} />)
    focusFirst(screen.getByTestId('box'))
    expect(screen.getByTestId('box')).toHaveFocus()
  })
})
