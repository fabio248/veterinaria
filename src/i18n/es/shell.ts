export const shellCopy = {
  appName: 'Clínica Veterinaria UES',
  appShortName: 'Clínica UES',
  appDescription: 'Registro de llegadas, cola de espera y expedientes de la Clínica Veterinaria UES.',
  skipToContent: 'Saltar al contenido',
  navLabel: 'Navegación principal',
  nav: {
    arrival: 'Llegada',
    queue: 'Cola',
    records: 'Expedientes',
  },
  /** «Más» tab on phones: opens the sheet with the other destinations and the account. */
  more: 'Más',
  /** Description of «Más» while one of its destinations is the current page. */
  moreCurrent: (label: string) => `Página actual: ${label}`,
  collapseSidebar: 'Contraer menú',
  expandSidebar: 'Expandir menú',
  /** Accessible name of the avatar button that opens the account menu. */
  accountLabel: (name: string) => `Cuenta de ${name}`,
  themeLabel: 'Tema',
  adminLabel: 'Administración',
  admin: {
    users: 'Usuarios',
    auditLog: 'Bitácora',
    forms: 'Formularios',
  },
  help: 'Ayuda',
  changePassword: 'Cambiar contraseña',
  logout: 'Cerrar sesión',
} as const
