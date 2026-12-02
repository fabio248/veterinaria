/** Copy owned by the shared UI components (src/components/ui). */
export const uiCopy = {
  showPassword: 'Mostrar contraseña',
  clearSearch: 'Borrar búsqueda',
  close: 'Cerrar',
  cancel: 'Cancelar',
  previous: 'Anterior',
  next: 'Siguiente',
  pagination: 'Paginación',
  page: (current: number, total: number) => `Página ${current} de ${total}`,
  characters: (count: string, max: string) => `${count} de ${max} caracteres`,
  loading: 'Cargando…',
  requestFailed: 'No se pudo completar. Revisa la señal e intenta de nuevo.',
  stepper: {
    label: 'Pasos',
    count: (current: number, total: number) => `Paso ${current} de ${total}`,
    complete: 'completado',
  },
  sort: {
    /** Default direction labels for text columns. */
    alphabetical: { asc: 'A–Z', desc: 'Z–A' },
    /** Direction labels for date columns. */
    chronological: { asc: 'más antiguo primero', desc: 'más reciente primero' },
    /** «Nombre (A–Z)»: an option in the sheet, and the chip's current value. */
    option: (field: string, direction: string) => `${field} (${direction})`,
    /** Accessible name of a column header button: what clicking it does. */
    header: (field: string, direction: string) => `${field}: ordenar ${direction}`,
    /** Visible prefix of the «Orden» chip. */
    chip: 'Orden:',
    sheetTitle: 'Ordenar por',
  },
} as const
