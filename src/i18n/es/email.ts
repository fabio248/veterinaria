/** Copy of the emails the app sends (invites and password links). Built in src/lib/email/templates.ts. */
export const emailCopy = {
  invite: {
    subject: (appName: string) => `Te damos acceso a ${appName}`,
    greeting: (name: string) => `Hola, ${name}:`,
    intro: (appName: string) =>
      `La administración te creó una cuenta en ${appName}. Para empezar, crea tu contraseña con este enlace:`,
    action: 'Crear mi contraseña',
  },
  reset: {
    subject: (appName: string) => `Restablece tu contraseña de ${appName}`,
    greeting: (name: string) => `Hola, ${name}:`,
    intro: () =>
      'La administración pidió restablecer tu contraseña. Elige una nueva con este enlace. Tu contraseña actual sigue funcionando hasta que la cambies.',
    action: 'Elegir una nueva contraseña',
  },
  expires: (hours: number) => `El enlace vence en ${hours} horas y solo se puede usar una vez.`,
  ignore: 'Si no esperabas este correo, ignóralo o avisa a la administración de la clínica.',
} as const
