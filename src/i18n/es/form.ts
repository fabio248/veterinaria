export const formCopy = {
  optional: '(opcional)',
  missing: (count: number) => (count === 1 ? 'Falta 1 dato' : `Faltan ${count} datos`),
  retry: 'Reintentar',
  pending: 'Sin señal: se enviará en cuanto vuelva la conexión.',
  slow: 'La conexión está lenta. Seguimos intentando…',
  leavePrompt: 'Tienes datos sin guardar en este formulario. ¿Salir y perderlos?',
} as const
