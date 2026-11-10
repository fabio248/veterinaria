import { THEME, type Theme } from '@/lib/theme'

export const shellCopy = {
  appName: 'Clínica Veterinaria UES',
  appShortName: 'Clínica UES',
  appDescription: 'Registro de llegadas, cola de espera y expedientes de la Clínica Veterinaria UES.',
  skipToContent: 'Saltar al contenido',
  navLabel: 'Navegación principal',
  nav: {
    arrival: 'Llegada',
    queue: 'Cola',
  },
  menuLabel: 'Más opciones',
  themeLabel: 'Tema',
} as const

export const THEME_LABEL = {
  [THEME.SYSTEM]: 'Sistema',
  [THEME.LIGHT]: 'Claro',
  [THEME.DARK]: 'Oscuro',
} satisfies Record<Theme, string>
