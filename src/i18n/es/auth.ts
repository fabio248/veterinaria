/** Copy of the sign-in page and the «Sin acceso» page. Error messages live in iniciar-sesion/actions.ts. */
export const authCopy = {
  login: {
    title: 'Iniciar sesión',
    subtitle: 'Ingresa con la cuenta que te asignó la administración.',
    // The e2e setup and the visual snapshots find the fields and the button by these names.
    email: 'Correo electrónico',
    password: 'Contraseña',
    submit: 'Iniciar sesión',
    submitting: 'Iniciando sesión…',
    forgotPassword: '¿Olvidaste tu contraseña? Pídele a la administración que la restablezca.',
    tagline: 'Llegadas, cola y consultas en un solo lugar.',
    taglineDetail: 'Sistema interno de la clínica veterinaria.',
  },
  forbidden: {
    title: 'No tienes acceso a esta página',
    description: 'Tu rol no incluye este permiso. Si lo necesitas para tu trabajo, pídelo a la administración.',
    backHome: 'Volver al inicio',
  },
} as const
