import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { emulateModalDialog } from '@/test/modal-dialog'

import {
  Avatar,
  ActionRowLink,
  ActionRowList,
  ActionRowNumber,
  ActionRowStatic,
  AlertLink,
  Button,
  Card,
  CardHeader,
  CardSkeleton,
  Choice,
  ChoiceGroup,
  DescriptionList,
  Dialog,
  Field,
  FormSkeleton,
  IconButton,
  initials,
  IconButtonLink,
  Input,
  ListSkeleton,
  LiveAlert,
  LoadingState,
  PageHeader,
  PageHeaderSkeleton,
  PageSection,
  PasswordInput,
  SearchInput,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonRegion,
  SortableHeader,
  SortSheet,
  StatGroup,
  Stepper,
  Table,
  TableSkeleton,
  Textarea,
  ToolbarSkeleton,
  type SortField,
  type SortValue,
} from '.'

describe('Field', () => {
  it('names the control by its label and describes it with the hint and the error', () => {
    render(
      <Field label="Teléfono" hint="8 dígitos." error="Escribe 8 dígitos." required>
        <Input />
      </Field>,
    )
    const input = screen.getByRole('textbox', { name: 'Teléfono' })
    expect(input).toHaveAccessibleDescription('8 dígitos. Escribe 8 dígitos.')
    expect(input).toBeInvalid()
    expect(input).toBeRequired()
  })

  it('keeps the label linked when the id is set on the Field or on the control', () => {
    render(
      <>
        <Field id="email" label="Correo">
          <Input />
        </Field>
        <Field label="Clave">
          <PasswordInput id="password" />
        </Field>
      </>,
    )
    expect(screen.getByRole('textbox', { name: 'Correo' })).toHaveAttribute('id', 'email')
    expect(screen.getByLabelText('Clave')).toBeInTheDocument()
  })

  it('leaves a control without an error valid', () => {
    render(
      <Field label="Nombre">
        <Input />
      </Field>,
    )
    expect(screen.getByRole('textbox', { name: 'Nombre' })).toBeValid()
  })

  it('marks optional fields in the label', () => {
    render(
      <Field label="Correo" optional>
        <Input type="email" />
      </Field>,
    )
    expect(screen.getByRole('textbox', { name: 'Correo (opcional)' })).toBeInTheDocument()
  })

  it('wires Select and Textarea the same way', () => {
    render(
      <>
        <Field label="Rol" error="Elige un rol.">
          <Select>
            <option>Admin</option>
          </Select>
        </Field>
        <Field label="Plan" requirement="Obligatorio para cerrar">
          <Textarea value="abc" onChange={() => {}} maxLength={10} showCount />
        </Field>
      </>,
    )
    expect(screen.getByRole('combobox', { name: 'Rol' })).toHaveAccessibleDescription('Elige un rol.')
    expect(screen.getByRole('textbox', { name: 'Plan' })).toHaveAccessibleDescription('Obligatorio para cerrar 3 de 10 caracteres')
  })

  it('reads the unit first, before the hint and the error', () => {
    render(
      <Field label="Peso" hint="Coma o punto decimal." error="Debe ser un número.">
        <Input suffix="kg" suffixLabel="en kilogramos" />
      </Field>,
    )
    expect(screen.getByRole('textbox', { name: 'Peso' })).toHaveAccessibleDescription('en kilogramos Coma o punto decimal. Debe ser un número.')
  })
})

describe('PasswordInput', () => {
  it('shows and hides the password with a pressed toggle', async () => {
    const user = userEvent.setup()
    render(
      <Field label="Contraseña">
        <PasswordInput defaultValue="secreta-123" />
      </Field>,
    )
    const input = screen.getByLabelText('Contraseña')
    const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' })
    expect(input).toHaveAttribute('type', 'password')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    await user.click(toggle)
    expect(input).toHaveAttribute('type', 'text')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('SearchInput', () => {
  function Search({ onClear }: { onClear: () => void }) {
    const [value, setValue] = useState('')
    return (
      <Field label="Buscar" hideLabel>
        <SearchInput
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onClear={() => {
            setValue('')
            onClear()
          }}
        />
      </Field>
    )
  }

  it('offers a clear button only while there is text', async () => {
    const user = userEvent.setup()
    const onClear = vi.fn()
    render(<Search onClear={onClear} />)
    expect(screen.queryByRole('button', { name: 'Borrar búsqueda' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'copito')
    await user.click(screen.getByRole('button', { name: 'Borrar búsqueda' }))
    expect(onClear).toHaveBeenCalledOnce()
    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Borrar búsqueda' })).not.toBeInTheDocument()
  })
})

describe('Avatar', () => {
  it('takes the initials of the first and last words, accents and case kept readable', () => {
    expect(initials('Médico Dev')).toBe('MD')
    expect(initials('  maría   josé   ávila ')).toBe('MÁ')
    expect(initials('Practicante')).toBe('PR')
    expect(initials('   ')).toBe('?')
  })

  it('is decorative: hidden from assistive technology', () => {
    const { container } = render(<Avatar name="Admin Dev" size="lg" />)
    const avatar = container.firstElementChild
    expect(avatar).toHaveTextContent('AD')
    expect(avatar).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('Button', () => {
  it('is disabled and busy while loading', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    render(
      <Button loading onClick={onClick}>
        Guardando…
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Guardando…' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    await user.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('does not submit forms unless asked to', () => {
    render(<Button>Cancelar</Button>)
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveAttribute('type', 'button')
  })
})

describe('IconButton', () => {
  it('is named by its label', () => {
    render(<IconButton icon="close" label="Cerrar" />)
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument()
  })
})

describe('ChoiceGroup', () => {
  it('groups choices under the legend and describes the group with its error', () => {
    render(
      <ChoiceGroup legend="Especie" error="Elige una especie.">
        <Choice type="radio" name="s" label="Canino" />
        <Choice type="radio" name="s" label="Felino" appearance="chip" />
      </ChoiceGroup>,
    )
    const group = screen.getByRole('group', { name: 'Especie' })
    expect(group).toHaveAccessibleDescription('Elige una especie.')
    expect(screen.getByRole('radio', { name: 'Felino' })).toBeInTheDocument()
  })
})

describe('LiveAlert', () => {
  it('announces non-error messages politely and errors assertively', () => {
    const { rerender } = render(<LiveAlert alert={{ tone: 'success', message: 'Borrador guardado.' }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Borrador guardado.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    rerender(<LiveAlert alert={{ tone: 'error', message: 'No se pudo guardar.' }} />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo guardar.')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})

describe('LiveAlert details', () => {
  it('puts details in the message and keeps actions for buttons', () => {
    render(
      <LiveAlert
        alert={{ tone: 'warning', message: 'Hay cambios más recientes.' }}
        details={<p>Se perderán tus cambios.</p>}
        actions={<Button>Cargar versión actual</Button>}
      />,
    )
    const message = screen.getByText('Se perderán tus cambios.')
    const button = screen.getByRole('button', { name: 'Cargar versión actual' })
    expect(screen.getByRole('status')).toContainElement(message)
    expect(message.parentElement).not.toBe(button.parentElement)
  })
})

describe('Dialog', () => {
  it('focuses the element given in initialFocusRef when it opens', () => {
    // jsdom has no showModal: emulate opening, focus is what this test is about.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    function Confirm() {
      const cancelRef = useRef<HTMLButtonElement>(null)
      return (
        <Dialog open onClose={() => {}} title="¿Desactivar?" initialFocusRef={cancelRef}>
          <Button variant="ghost">Sí, desactivar</Button>
          <Button ref={cancelRef}>Cancelar</Button>
        </Dialog>
      )
    }
    render(<Confirm />)
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
  })

  it('docks to the bottom edge with placement="sheet" and closes from its close button', async () => {
    const user = userEvent.setup()
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    const onClose = vi.fn()
    render(
      <Dialog open onClose={onClose} title="Ordenar por" placement="sheet" dismissible>
        <Button variant="ghost">Nombre, A–Z</Button>
      </Dialog>,
    )
    const sheet = screen.getByRole('dialog', { name: 'Ordenar por' })
    expect(sheet).toHaveClass('dialog--sheet')
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('Dialog returnFocusRef', () => {
  let modal: ReturnType<typeof emulateModalDialog>
  beforeEach(() => {
    modal = emulateModalDialog()
  })
  afterEach(() => modal.restore())

  function Opener({ withReturnFocus = true }: { withReturnFocus?: boolean }) {
    const [open, setOpen] = useState(false)
    const openerRef = useRef<HTMLButtonElement>(null)
    return (
      <>
        <Button ref={openerRef} onClick={() => setOpen(true)}>
          Abrir
        </Button>
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          title="Opciones"
          dismissible
          returnFocusRef={withReturnFocus ? openerRef : undefined}
        />
      </>
    )
  }

  it('focuses the opener only after the dialog element is closed', async () => {
    const user = userEvent.setup()
    render(<Opener />)
    const opener = screen.getByRole('button', { name: 'Abrir' })
    await user.click(opener)
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()
    modal.trackFocus(opener, 'opener')

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(modal.log).toEqual(['showModal', 'close', 'focus opener'])
    expect(opener).toHaveFocus()
  })

  it('leaves focus to the browser without it', async () => {
    const user = userEvent.setup()
    render(<Opener withReturnFocus={false} />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(modal.log).toEqual(['showModal', 'close'])
  })

  it('closes once on Escape (no extra cancel) and returns focus to the element focused before opening', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    function Confirm() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <Button onClick={() => setOpen(true)}>Desactivar usuario</Button>
          <Dialog
            open={open}
            onClose={() => {
              onClose()
              setOpen(false)
            }}
            title="¿Desactivar?"
            actions={<Button>Cancelar</Button>}
          />
        </>
      )
    }
    render(<Confirm />)
    const opener = screen.getByRole('button', { name: 'Desactivar usuario' })
    await user.click(opener)
    modal.trackFocus(opener, 'opener')
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(modal.log).toEqual(['showModal', 'close', 'focus opener'])
  })

  it('keeps Tab inside the open dialog, wrapping at both ends', async () => {
    const user = userEvent.setup()
    render(
      <>
        <Button>Detrás</Button>
        <Dialog open onClose={() => {}} title="¿Desactivar?" dismissible actions={<Button>Desactivar</Button>} />
      </>,
    )
    // showModal focused the first control: the close button.
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Desactivar' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Desactivar' })).toHaveFocus()
  })
})

describe('Table', () => {
  it('names its scroll region with the caption, even when the caption is hidden', () => {
    render(
      <Table caption="Cambios" captionHidden density="compact">
        <tbody>
          <tr>
            <td>Rol</td>
          </tr>
        </tbody>
      </Table>,
    )
    expect(screen.getByRole('region', { name: 'Cambios' })).toBeInTheDocument()
  })
})

type DemoKey = 'name' | 'createdAt'
const SORT_FIELDS: SortField<DemoKey>[] = [
  { key: 'name', label: 'Nombre' },
  {
    key: 'createdAt',
    label: 'Creación',
    defaultDirection: 'desc',
    directionLabels: { asc: 'más antiguo primero', desc: 'más reciente primero' },
  },
]

describe('SortableHeader', () => {
  function SortableTable({ initial, onChange }: { initial: SortValue<DemoKey>; onChange?: (next: SortValue<DemoKey>) => void }) {
    const [sort, setSort] = useState(initial)
    return (
      <Table caption="Pacientes">
        <thead>
          <tr>
            {SORT_FIELDS.map((field) => (
              <SortableHeader
                key={field.key}
                field={field}
                value={sort}
                onChange={(next) => {
                  setSort(next)
                  onChange?.(next)
                }}
              />
            ))}
            <th scope="col">Acciones</th>
          </tr>
        </thead>
      </Table>
    )
  }

  it('marks only the active column with aria-sort and names each button after what a click does', () => {
    render(<SortableTable initial={{ key: 'name', direction: 'asc' }} />)
    const name = screen.getByRole('columnheader', { name: 'Nombre' })
    const created = screen.getByRole('columnheader', { name: 'Creación' })
    expect(name).toHaveAttribute('aria-sort', 'ascending')
    expect(created).not.toHaveAttribute('aria-sort')
    expect(screen.getByRole('columnheader', { name: 'Acciones' })).not.toHaveAttribute('aria-sort')
    expect(screen.getByRole('button', { name: 'Nombre: ordenar Z–A' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Creación: ordenar más reciente primero' })).toBeInTheDocument()
  })

  it('toggles the active column and moves aria-sort to a newly clicked one in its default direction', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<SortableTable initial={{ key: 'name', direction: 'asc' }} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: 'Nombre: ordenar Z–A' }))
    expect(onChange).toHaveBeenLastCalledWith({ key: 'name', direction: 'desc' })
    expect(screen.getByRole('columnheader', { name: 'Nombre' })).toHaveAttribute('aria-sort', 'descending')
    expect(screen.getByRole('button', { name: 'Nombre: ordenar A–Z' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Creación: ordenar más reciente primero' }))
    expect(onChange).toHaveBeenLastCalledWith({ key: 'createdAt', direction: 'desc' })
    expect(screen.getByRole('columnheader', { name: 'Creación' })).toHaveAttribute('aria-sort', 'descending')
    expect(screen.getByRole('columnheader', { name: 'Nombre' })).not.toHaveAttribute('aria-sort')
    expect(screen.getAllByRole('columnheader').filter((header) => header.hasAttribute('aria-sort'))).toHaveLength(1)
  })

  it('is controlled: without a new value from the parent, the header does not change', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Table caption="Pacientes">
        <thead>
          <tr>
            <SortableHeader field={SORT_FIELDS[0]} value={{ key: 'name', direction: 'asc' }} onChange={onChange} />
          </tr>
        </thead>
      </Table>,
    )
    await user.click(screen.getByRole('button', { name: 'Nombre: ordenar Z–A' }))
    expect(onChange).toHaveBeenCalledWith({ key: 'name', direction: 'desc' })
    expect(screen.getByRole('columnheader', { name: 'Nombre' })).toHaveAttribute('aria-sort', 'ascending')
  })
})

describe('SortSheet', () => {
  let modal: ReturnType<typeof emulateModalDialog>
  beforeEach(() => {
    modal = emulateModalDialog()
  })
  afterEach(() => modal.restore())

  function ControlledSheet({ onChange }: { onChange?: (next: SortValue<DemoKey>) => void }) {
    const [sort, setSort] = useState<SortValue<DemoKey>>({ key: 'name', direction: 'asc' })
    return (
      <SortSheet
        fields={SORT_FIELDS}
        value={sort}
        onChange={(next) => {
          setSort(next)
          onChange?.(next)
        }}
      />
    )
  }

  it('shows the current sort on the chip and lists one option per field and direction', async () => {
    const user = userEvent.setup()
    render(<ControlledSheet />)
    const chip = screen.getByRole('button', { name: 'Orden: Nombre (A–Z)' })
    expect(chip).toHaveAttribute('aria-haspopup', 'dialog')
    expect(chip).toHaveAttribute('aria-expanded', 'false')

    await user.click(chip)
    const sheet = screen.getByRole('dialog', { name: 'Ordenar por' })
    expect(chip).toHaveAttribute('aria-expanded', 'true')
    const options = within(sheet).getAllByRole('radio')
    expect(options.map((option) => option.closest('label')?.textContent)).toEqual([
      'Nombre (A–Z)',
      'Nombre (Z–A)',
      'Creación (más reciente primero)',
      'Creación (más antiguo primero)',
    ])
    expect(within(sheet).getByRole('radio', { name: 'Nombre (A–Z)' })).toBeChecked()
    expect(within(sheet).getByRole('radio', { name: 'Nombre (A–Z)' })).toHaveFocus()
  })

  it('applies the chosen option, closes and returns focus to the chip', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<ControlledSheet onChange={onChange} />)
    const chip = screen.getByRole('button', { name: 'Orden: Nombre (A–Z)' })
    await user.click(chip)
    expect(chip).not.toHaveFocus()
    modal.trackFocus(chip, 'chip')
    await user.click(screen.getByRole('radio', { name: 'Creación (más reciente primero)' }))

    expect(onChange).toHaveBeenCalledWith({ key: 'createdAt', direction: 'desc' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // Focus moves only once the dialog is closed (before that the chip is inert).
    expect(modal.log.slice(-2)).toEqual(['close', 'focus chip'])
    expect(modal.log).not.toContain('focus blocked')
    expect(chip).toHaveAccessibleName('Orden: Creación (más reciente primero)')
    expect(chip).toHaveFocus()
  })

  it('closes when the current option is tapped again, without a change', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<ControlledSheet onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Orden: Nombre (A–Z)' }))
    await user.click(screen.getByRole('radio', { name: 'Nombre (A–Z)' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('applies options while moving with arrow keys, and closes only on Enter', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<ControlledSheet onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Orden: Nombre (A–Z)' }))
    await user.keyboard('{ArrowDown}')
    expect(onChange).toHaveBeenLastCalledWith({ key: 'name', direction: 'desc' })
    expect(screen.getByRole('radio', { name: 'Nombre (Z–A)' })).toHaveFocus()
    expect(screen.getByRole('dialog', { name: 'Ordenar por' })).toBeInTheDocument()

    await user.keyboard('{Enter}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Orden: Nombre (Z–A)' })).toHaveFocus()
  })

  it('closes on Escape and returns focus to the chip', async () => {
    const user = userEvent.setup()
    render(<ControlledSheet />)
    const chip = screen.getByRole('button', { name: 'Orden: Nombre (A–Z)' })
    await user.click(chip)
    modal.trackFocus(chip, 'chip')
    // The browser turns Escape on a modal <dialog> into a `cancel` event.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(modal.log.slice(-2)).toEqual(['close', 'focus chip'])
    expect(chip).toHaveFocus()
  })
})

describe('StatGroup', () => {
  it('pairs each number with its label as a term and definition, under its heading', () => {
    render(
      <StatGroup
        title="Hoy en la clínica"
        stats={[
          { label: 'En espera', value: 4 },
          { label: 'Atendidos', value: 6 },
        ]}
        footer="Espera más larga: 38 min"
      />,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Hoy en la clínica' })).toBeInTheDocument()
    expect(screen.getAllByRole('term').map((term) => term.textContent)).toEqual(['En espera', 'Atendidos'])
    expect(screen.getAllByRole('definition').map((value) => value.textContent)).toEqual(['4', '6'])
    expect(screen.getByText('Espera más larga: 38 min')).toBeInTheDocument()
  })
})

describe('AlertLink', () => {
  it('is one link named by its title and message, with the tone icon', () => {
    render(
      <AlertLink href="/cola" tone="error" icon="warning" title="1 emergencia en espera">
        Rocky · Turno 9
      </AlertLink>,
    )
    const link = screen.getByRole('link', { name: '1 emergencia en espera Rocky · Turno 9' })
    expect(link).toHaveAttribute('href', '/cola')
    expect(link).toHaveAttribute('data-tone', 'error')
    expect(link.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2)
  })
})

describe('ActionRowList', () => {
  it('puts each row in a list item and reads the turn label before the number', () => {
    render(
      <ActionRowList>
        <ActionRowLink href="/a" leading={<ActionRowNumber value={11} label="Turno" />} label="Canela" labelMeta="2026-2" />
        {null}
        <ActionRowLink href="/b" leading={<ActionRowNumber value={9} label="Turno" tone="alert" />} label="Rocky" />
      </ActionRowList>,
    )
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByRole('link')).toHaveAccessibleName('Turno 11 Canela 2026-2')
  })

  it('keeps a static row out of the tab order and names its trailing link by the label', () => {
    render(
      <ActionRowList>
        <ActionRowStatic
          label="Toby"
          description="Rosa Alvarado · 20 nov"
          trailing={<IconButtonLink href="/llegada/paciente/p1" icon="plus" variant="tint" label="Agregar a Toby a la cola" />}
        />
      </ActionRowList>,
    )
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Agregar a Toby a la cola' })).toHaveAttribute('href', '/llegada/paciente/p1')
  })
})

describe('Stepper', () => {
  const STEPS = ['Mascota', 'Propietario', 'Hoy']

  it('marks the current step with aria-current and says «Paso N de M»', () => {
    render(<Stepper steps={STEPS} current={1} />)
    const list = screen.getByRole('list', { name: 'Pasos' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([null, 'step', null])
    expect(items[1]).toHaveTextContent('2 · Propietario')
    expect(screen.getByText(/Paso 2 de 3/)).toHaveTextContent('Paso 2 de 3: Propietario')
  })

  it('marks completed steps with an icon and a text, not color alone', () => {
    render(<Stepper steps={STEPS} current={2} />)
    const [first, second, third] = screen.getAllByRole('listitem')
    for (const done of [first, second]) {
      expect(done).toHaveTextContent('(completado)')
      expect(done.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    }
    expect(third).not.toHaveTextContent('completado')
    expect(third.querySelector('svg')).toBeNull()
    expect(third).toHaveAttribute('aria-current', 'step')
  })

  it('announces the step change politely, unless the page does it', () => {
    const { rerender } = render(<Stepper steps={STEPS} current={0} />)
    const count = screen.getByText(/Paso 1 de 3/)
    expect(count).toHaveAttribute('aria-live', 'polite')
    rerender(<Stepper steps={STEPS} current={1} />)
    expect(count).toHaveTextContent('Paso 2 de 3: Propietario')

    rerender(<Stepper steps={STEPS} current={1} announce={false} />)
    expect(screen.getByText(/Paso 2 de 3/)).not.toHaveAttribute('aria-live')
  })
})

describe('SegmentedControl stats', () => {
  function Stats() {
    const [value, setValue] = useState<'waiting' | 'care' | 'done' | null>('waiting')
    return (
      <SegmentedControl
        label="Estado de la cola"
        appearance="stats"
        value={value}
        onChange={setValue}
        options={[
          { value: 'waiting', label: 'En espera', count: 4 },
          { value: 'care', label: 'En atención', count: 1 },
          { value: 'done', label: 'Atendidos', count: 0 },
        ]}
      />
    )
  }

  it('reads the label before the count and moves aria-pressed on click', async () => {
    render(<Stats />)
    const group = screen.getByRole('group', { name: 'Estado de la cola' })
    const waiting = within(group).getByRole('button', { name: 'En espera 4' })
    const done = within(group).getByRole('button', { name: 'Atendidos 0' })
    expect(waiting).toHaveAttribute('aria-pressed', 'true')
    expect(done).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(done)
    expect(done).toHaveAttribute('aria-pressed', 'true')
    expect(waiting).toHaveAttribute('aria-pressed', 'false')
  })

  it('presses nothing while the value is null', () => {
    render(
      <SegmentedControl label="Vista" appearance="stats" value={null} onChange={() => {}} options={[{ value: 'a', label: 'A', count: 1 }]} />,
    )
    expect(screen.getByRole('button', { name: 'A 1' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('DescriptionList tiles and alerts', () => {
  it('reads a flagged value with its icon and text, and leaves the others unflagged', () => {
    render(
      <DescriptionList
        layout="tiles"
        items={[
          { key: 'w', term: 'Peso', detail: '12,4 kg' },
          { key: 't', term: 'Temperatura', detail: '40,1 °C', alert: { tone: 'error', label: 'Fuera de rango' } },
          { key: 'h', term: 'Fr. cardíaca', detail: '140 lpm', alert: { tone: 'warning', label: 'Alta' } },
        ]}
      />,
    )
    const values = screen.getAllByRole('definition')
    expect(values.map((value) => value.textContent)).toEqual(['12,4 kg', '40,1 °CFuera de rango', '140 lpmAlta'])
    expect(values[0].querySelector('svg')).toBeNull()
    for (const flagged of [values[1], values[2]]) {
      expect(flagged.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    }
  })
})

describe('PageSection', () => {
  it('is a region named by its heading, with the meta text', () => {
    render(
      <PageSection title="Examen físico" meta="11 sistemas">
        <p>Contenido</p>
      </PageSection>,
    )
    const region = screen.getByRole('region', { name: 'Examen físico' })
    expect(within(region).getByRole('heading', { level: 2, name: 'Examen físico' })).toBeInTheDocument()
    expect(region).toHaveTextContent('11 sistemas')
  })
})

describe('CardHeader size="sm"', () => {
  it('keeps the heading level and names the section', () => {
    render(
      <Card as="section" aria-labelledby="owner">
        <CardHeader size="sm" titleId="owner" title="Propietario" />
      </Card>,
    )
    expect(screen.getByRole('region', { name: 'Propietario' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Propietario' })).toBeInTheDocument()
  })
})

describe('Field layout="row" and Choice size="sm"', () => {
  it('keeps the label, unit, hint and error wiring of a stacked field', () => {
    render(
      <Field layout="row" label="Peso" hint="Coma o punto decimal." error="Debe ser un número.">
        <Input name="weightKg" inputMode="decimal" suffix="kg" suffixLabel="en kilogramos" />
      </Field>,
    )
    const input = screen.getByRole('textbox', { name: 'Peso' })
    expect(input).toHaveAttribute('name', 'weightKg')
    expect(input).toHaveAccessibleDescription('en kilogramos Coma o punto decimal. Debe ser un número.')
    expect(input).toBeInvalid()
  })

  it('a small choice is still a labelled native radio', async () => {
    render(
      <ChoiceGroup legend="Ojos">
        <Choice type="radio" name="ojos" label="Normal" size="sm" />
        <Choice type="radio" name="ojos" label="Anormal" size="sm" />
      </ChoiceGroup>,
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Anormal' }))
    expect(screen.getByRole('radio', { name: 'Anormal' })).toBeChecked()
    expect(screen.getByRole('group', { name: 'Ojos' })).toBeInTheDocument()
  })
})

describe('PageHeader eyebrow', () => {
  it('renders the eyebrow before the h1, outside the heading', () => {
    render(<PageHeader eyebrow="Expediente 2026-3" title="Canela" description="Canino · Mestiza" />)
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading).toHaveTextContent(/^Canela$/)
    const eyebrow = screen.getByText('Expediente 2026-3')
    expect(eyebrow.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('Skeletons', () => {
  it('announce the loading state once and hide every shape from screen readers', () => {
    const { container } = render(
      <SkeletonRegion label="Cargando usuarios…">
        <PageHeaderSkeleton actions={1} />
        <ToolbarSkeleton filters={3} />
        <TableSkeleton columns={4} rows={3} />
        <ListSkeleton rows={2} />
        <CardSkeleton />
        <FormSkeleton />
      </SkeletonRegion>,
    )
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Cargando usuarios…')
    const region = container.querySelector('[aria-busy="true"]')
    expect(region).not.toBeNull()
    for (const child of region!.children) {
      if (child.getAttribute('role') !== 'status') expect(child).toHaveAttribute('aria-hidden', 'true')
    }
    // No text but the status: nothing for a screen reader to read twice.
    expect(container.textContent).toBe('Cargando usuarios…')
  })

  it('defaults the announcement to «Cargando…»', () => {
    render(
      <SkeletonRegion>
        <Skeleton />
      </SkeletonRegion>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…')
  })

  it('draws as many rows and columns as asked', () => {
    const { container } = render(<TableSkeleton columns={5} rows={4} />)
    const rows = container.querySelectorAll('[style*="--columns"]')
    // Header + 4 rows, each with 5 cells.
    expect(rows).toHaveLength(5)
    expect(rows[1].children).toHaveLength(5)
  })

  it('keeps LoadingState visible and announced', () => {
    render(<LoadingState label="Cargando historial…" rows={2} />)
    expect(screen.getByRole('status')).toHaveTextContent('Cargando historial…')
    expect(screen.getByRole('status')).toBeVisible()
  })
})
