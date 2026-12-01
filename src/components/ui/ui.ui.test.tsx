import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Button, Choice, ChoiceGroup, Dialog, Field, IconButton, Input, LiveAlert, PasswordInput, SearchInput, Select, Table, Textarea } from '.'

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
