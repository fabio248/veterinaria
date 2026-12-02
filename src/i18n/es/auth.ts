/**
 * Copy of the sign-in, create-password, account-password and «Sin acceso» pages. Form error
 * messages live next to their actions.
 */
export const authCopy = {
  login: {
    title: 'Iniciar sesión',
    subtitle: 'Ingresa con la cuenta que te asignó la administración.',
    // The e2e setup and the visual snapshots find the fields and the button by these names.
    email: 'Correo electrónico',
    password: 'Contraseña',
    submit: 'Iniciar sesión',
    submitting: 'Iniciando sesión…',
    forgotPassword: '¿Olvidaste tu contraseña? Pídele a la administración que te envíe un enlace para restablecerla.',
    passwordSet: 'Tu contraseña quedó guardada. Inicia sesión con ella.',
    tagline: 'Llegadas, cola y consultas en un solo lugar.',
    taglineDetail: 'Sistema interno de la clínica veterinaria.',
    // «Foto de <photographer> en Unsplash», the credit Unsplash requires for a hotlinked photo.
    photoCredit: { by: 'Foto de', on: 'en' },
  },
  setPassword: {
    inviteTitle: 'Crea tu contraseña',
    resetTitle: 'Elige una nueva contraseña',
    subtitle: (name: string, email: string) => `Hola, ${name}. Será tu contraseña para entrar como ${email}.`,
    password: 'Nueva contraseña',
    passwordHint: 'Mínimo 8 caracteres. Solo tú la conocerás.',
    confirmPassword: 'Repite la contraseña',
    submit: 'Guardar contraseña',
    submitting: 'Guardando…',
    invalidTitle: 'Este enlace ya no sirve',
    invalidSubtitle: 'Venció, ya se usó o se envió uno más reciente. Pídele a la administración que te envíe uno nuevo.',
    backToLogin: 'Ir a iniciar sesión',
  },
  accountPassword: {
    title: 'Cambiar contraseña',
    description: 'Al cambiarla se cerrarán tus sesiones en otros dispositivos.',
    currentPassword: 'Contraseña actual',
    password: 'Nueva contraseña',
    passwordHint: 'Mínimo 8 caracteres.',
    confirmPassword: 'Repite la nueva contraseña',
    submit: 'Cambiar contraseña',
    submitting: 'Guardando…',
  },
  forbidden: {
    title: 'No tienes acceso a esta página',
    description: 'Tu rol no incluye este permiso. Si lo necesitas para tu trabajo, pídelo a la administración.',
    backHome: 'Volver al inicio',
  },
} as const
