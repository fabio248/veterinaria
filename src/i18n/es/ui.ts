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
} as const
