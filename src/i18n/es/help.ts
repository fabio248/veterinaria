import type { PermissionKey } from '@/lib/auth/types'

/**
 * Copy of the in-app user guide (/ayuda). Text between «comillas» is rendered as an on-screen
 * control name (a button, tab or field), so write control names exactly as the app shows them.
 *
 * `image` is a screenshot name from `scripts/help-screenshots.mts`; `marks` explains the numbered
 * rings drawn on that screenshot, in order (mark 1 first).
 */
/**
 * Who sees a section, step, note or summary item. Absent = everyone who sees its parent.
 * Gate tips by permission, never by role: a new role gets the right tips without touching this file.
 */
export type HelpGate = {
  /** Shown only to users with at least one of these permissions. */
  anyPermission?: PermissionKey[]
  /** Hidden from users with any of these, e.g. a general tip that a supervisor tip replaces. */
  nonePermission?: PermissionKey[]
}

export type HelpNote = HelpGate & {
  tone: 'info' | 'warning'
  title?: string
  text: string
}

export type HelpStep = HelpGate & {
  title: string
  body: string[]
  image?: { name: string; alt: string; phone?: boolean }
  marks?: string[]
  notes?: HelpNote[]
}

export type HelpSection = HelpGate & {
  id: string
  title: string
  intro: string
  /** Who the section is for, shown as a badge. */
  audience: string
  steps: HelpStep[]
  notes?: HelpNote[]
}

export const helpCopy = {
  title: 'Ayuda',
  metaTitle: 'Ayuda · Veterinaria',
  description: 'Guía paso a paso de los flujos principales: de la llegada del paciente al cierre de la consulta.',
  tocLabel: 'En esta guía',
  search: {
    label: 'Buscar en la guía',
    placeholder: 'Contraseña, borrador, emergencia…',
    results: (count: number, sections: number) =>
      `${count} ${count === 1 ? 'resultado' : 'resultados'} en ${sections} ${sections === 1 ? 'sección' : 'secciones'}`,
    sectionCount: (count: number) => `${count} ${count === 1 ? 'resultado' : 'resultados'}`,
    noResultsTitle: (query: string) => `Nada coincide con «${query}»`,
    noResultsText: 'Prueba con otra palabra o con el nombre de un botón, como «Llamar siguiente» o «Guardar borrador».',
    clear: 'Borrar búsqueda',
  },
  backToIndex: 'Índice',
  backToIndexLabel: 'Volver al índice y la búsqueda',
  legendLabel: 'En la imagen',
  openImage: 'Abrir la imagen en tamaño completo',
  stepLabel: (n: number) => `Paso ${n}`,
  summary: {
    title: 'El recorrido de un paciente',
    items: [
      { label: 'Llegada', text: 'Buscas al paciente (o lo registras) y le das un turno.', anyPermission: ['queue:manage'] },
      { label: 'Cola', text: 'El paciente espera; lo llamas e inicias la atención.', anyPermission: ['queue:manage'] },
      { label: 'Expediente', text: 'Ves sus datos y su historial clínico.', anyPermission: ['consultations:read'] },
      {
        label: 'Consulta',
        text: 'Registras la consulta, la guardas como borrador y la cierras.',
        anyPermission: ['consultations:write'],
      },
    ] satisfies (HelpGate & { label: string; text: string })[],
  },
  screenshotsNote:
    'Las capturas usan datos de demostración y el tema claro en una computadora. En el teléfono las pantallas son las mismas, con la navegación abajo.',
} as const

export const helpSections: HelpSection[] = [
  {
    id: 'primeros-pasos',
    title: 'Entrar y moverte por la app',
    intro: 'Cómo iniciar sesión, dónde está cada cosa y cómo cambiar tu contraseña o el tema de color.',
    audience: 'Todo el personal',
    steps: [
      {
        title: 'Inicia sesión',
        body: [
          'Escribe el correo y la contraseña de la cuenta que te creó la administración y presiona «Iniciar sesión». Al entrar llegas a «Llegada».',
          'No hay registro por cuenta propia: la administración crea tu cuenta y te llega un correo con un enlace para crear tu contraseña.',
        ],
        image: { name: '01-iniciar-sesion', alt: 'Pantalla de inicio de sesión con el correo, la contraseña y el botón Iniciar sesión' },
        marks: ['Tu «Correo electrónico».', 'Tu «Contraseña». El ojo la muestra mientras la escribes.', '«Iniciar sesión».'],
        notes: [
          {
            tone: 'warning',
            title: '¿Olvidaste tu contraseña?',
            text: 'Pídele a la administración que te envíe un enlace para restablecerla. El enlace vence en 48 horas y solo se puede usar una vez. Tu contraseña actual sigue funcionando hasta que elijas una nueva.',
          },
          {
            tone: 'info',
            title: 'Para administración',
            text: 'Cuando alguien olvide su contraseña, abre su ficha en «Usuarios» y presiona «Enviar enlace para restablecer». Nunca le pidas ni le dictes una contraseña.',
            anyPermission: ['users:manage'],
          },
          {
            tone: 'info',
            text: 'Tras 5 intentos fallidos seguidos, la app bloquea el inicio de sesión por unos 15 minutos. Espera y vuelve a intentarlo.',
          },
        ],
      },
      {
        title: 'Ubica la navegación',
        body: [
          'En computadora, el menú está a la izquierda y muestra solo las secciones que tu rol permite. El botón junto al logo contrae o expande el menú.',
          'En el teléfono, las mismas secciones están en la barra de abajo. «Más» abre el resto: tema, contraseña, esta ayuda y cerrar sesión.',
          '«Expedientes» (si tu rol puede ver pacientes) busca un paciente y abre su expediente directamente, sin pasar por la llegada.',
        ],
        image: { name: '22-telefono-cola', alt: 'La cola en un teléfono, con la barra de navegación en la parte inferior', phone: true },
        marks: ['Barra de navegación: «Llegada», «Cola», «Expedientes» y «Más».', 'El botón principal de la pantalla queda fijo sobre la barra.'],
        notes: [
          {
            tone: 'info',
            title: 'Para administración',
            text: '«Usuarios» y «Bitácora» aparecen bajo Administración en el menú de la izquierda; en el teléfono, dentro de «Más».',
            anyPermission: ['users:read', 'audit:read'],
          },
        ],
      },
      {
        title: 'Tu cuenta: tema, contraseña y salida',
        body: [
          'Presiona tu nombre (abajo a la izquierda en computadora, tus iniciales arriba a la derecha en el teléfono) para abrir el menú de tu cuenta.',
        ],
        image: { name: '17-menu-cuenta', alt: 'Menú de la cuenta abierto, con el selector de tema, Cambiar contraseña y Cerrar sesión' },
        marks: [
          '«Tema»: «Claro», «Oscuro» o «Sistema» (sigue el de tu dispositivo). Se guarda en este navegador.',
          '«Cambiar contraseña»: te pide la actual y la nueva (mínimo 8 caracteres).',
          '«Cerrar sesión». Úsalo siempre en equipos compartidos.',
        ],
        notes: [
          {
            tone: 'info',
            text: 'Al cambiar tu contraseña se cierran tus sesiones en los demás dispositivos; en el que estás usando sigues dentro.',
          },
        ],
      },
    ],
    notes: [
      {
        tone: 'info',
        title: '«No tienes acceso a esta página»',
        text: 'Tu rol no incluye ese permiso. Si lo necesitas para tu trabajo, pídelo a la administración.',
      },
    ],
  },
  {
    id: 'llegada',
    title: 'Registrar la llegada de un paciente',
    intro: 'Cuando alguien llega con su mascota: búscala, agrégala a la cola y dile su número de turno.',
    audience: 'Todo el personal',
    anyPermission: ['queue:manage'],
    steps: [
      {
        title: 'Abre «Llegada»',
        body: [
          'La pantalla muestra el resumen del día: las llegadas de hoy, cuántos pacientes esperan y si hay emergencias. Arriba ves el próximo turno que se va a asignar.',
        ],
        image: { name: '02-llegada-resumen', alt: 'Pantalla Registrar llegada con el buscador, las llegadas de hoy y el resumen del día' },
        marks: [
          'El buscador: empieza siempre aquí.',
          '«Registrar nuevo paciente», solo si la búsqueda no lo encuentra.',
          '«Hoy en la clínica»: en espera, en atención y atendidos.',
        ],
      },
      {
        title: 'Busca primero',
        body: [
          'Escribe el nombre de la mascota, el del propietario, el DUI, el teléfono o el nº de expediente. La búsqueda arranca sola al dejar de escribir y tolera errores de tipeo.',
          'Toca el resultado correcto para continuar. Si hay varias mascotas con el mismo nombre, confirma con el propietario o el teléfono.',
          'Si buscas por el propietario (nombre, teléfono o DUI), debajo de sus mascotas aparece «Nueva mascota para …». Úsalo cuando trae una mascota que todavía no está registrada: el registro empieza con ese propietario ya elegido.',
        ],
        image: { name: '03-buscar-paciente', alt: 'Resultados de búsqueda para Canela, con cinco pacientes del mismo nombre' },
        marks: [
          'Lo que escribiste. Con nombres, mínimo 2 letras.',
          'Cada resultado muestra mascota, expediente, propietario y por qué coincide.',
          'Si de verdad no existe, «Registrar nuevo paciente».',
        ],
        notes: [
          {
            tone: 'warning',
            title: 'Buscar evita duplicados',
            text: 'Un paciente registrado dos veces queda con su historial partido en dos expedientes. Si el nombre no aparece, prueba con el teléfono del propietario o el nº de expediente antes de registrar uno nuevo.',
          },
        ],
      },
      {
        title: 'Completa la visita de hoy',
        body: [
          'Indica quién trae a la mascota, si es una emergencia y el motivo. Todo menos «¿Quién lo trae hoy?» es opcional. Al terminar presiona «Agregar a la cola».',
        ],
        image: { name: '04-agregar-a-la-cola', alt: 'Formulario Agregar a la cola con quién trae a la mascota, emergencia, motivo y nota' },
        marks: [
          'Quién la trae: el propietario u «Otra persona» (escribes su nombre y teléfono).',
          '«Emergencia»: actívala solo si necesita atención inmediata. Irá al inicio de la cola.',
          '«Motivo»: puedes marcar varios. La consulta los trae ya marcados y deciden qué se pide para cerrarla.',
          '«Agregar a la cola». La «Nota» de arriba la verá el médico en la cola.',
        ],
        notes: [
          {
            tone: 'info',
            text: 'Si la mascota ya está en la cola de hoy, la app te avisa y el botón cambia a «Agregar otra vez». Úsalo solo si de verdad necesita un segundo turno.',
          },
        ],
      },
      {
        title: 'Dile su turno',
        body: [
          'La app asigna el turno y lo muestra en grande. Dile el número a la persona. Los turnos empiezan en 1 cada día y no se reutilizan.',
        ],
        image: { name: '05-turno-asignado', alt: 'Pantalla de turno asignado con el número de turno y los datos del paciente' },
        marks: [
          'El turno que debes decirle a la persona.',
          '«Registrar otra llegada» te regresa al buscador; «Ver la cola» abre la cola.',
          '«Deshacer», si te equivocaste de paciente.',
        ],
        notes: [
          {
            tone: 'warning',
            title: '«Deshacer» actúa de inmediato',
            text: 'Cancela el turno sin pedir confirmación. Si fue un error, presiona «Restaurar» en el mismo aviso. «Deshacer» solo aparece mientras el paciente sigue en espera.',
          },
        ],
      },
    ],
  },
  {
    id: 'nuevo-paciente',
    title: 'Registrar un paciente nuevo',
    intro: 'Si la búsqueda no lo encuentra, regístralo en tres pasos. Solo lo básico: mascota, propietario y la visita de hoy.',
    audience: 'Todo el personal',
    anyPermission: ['patients:write'],
    steps: [
      {
        title: 'Mascota',
        body: [
          'Desde «Llegada», presiona «Registrar nuevo paciente». Completa el nombre, la especie y el sexo. La edad y la raza son opcionales; si no sabes la fecha de nacimiento, usa «Edad aproximada».',
        ],
        image: { name: '06-nuevo-paciente-mascota', alt: 'Primer paso del registro: datos de la mascota con el número de expediente sugerido' },
        marks: [
          '«Nº de expediente»: viene sugerido. Si ya tiene expediente en papel, escribe ese número.',
          '«Nombre» de la mascota.',
          '«Siguiente: Propietario».',
        ],
        notes: [
          {
            tone: 'info',
            title: 'Sobre el nº de expediente',
            text: 'No se puede repetir, se guarda en mayúsculas y admite hasta 20 caracteres. El número de un paciente eliminado no se vuelve a usar.',
          },
        ],
      },
      {
        title: 'Propietario',
        body: [
          'Empieza por el teléfono: al completar los 8 dígitos, la app revisa si ya pertenece a alguien. Si aparece «Este teléfono ya es de …» con sus mascotas, presiona «Usar a …» y el propietario queda elegido sin volver a escribir sus datos. Lo mismo pasa con el DUI.',
          'Si no aparece nadie, escribe nombres y apellidos. El teléfono es opcional pero recomendado. El DUI también es opcional y la app verifica que sea válido.',
        ],
        image: { name: '07-nuevo-paciente-propietario', alt: 'Segundo paso del registro: datos del propietario' },
        marks: ['«Teléfono celular», 8 dígitos. Escríbelo primero.', '«Nombres» y «Apellidos» del propietario.', '«Siguiente: Hoy».'],
        notes: [
          {
            tone: 'info',
            title: 'Un propietario, varias mascotas',
            text: 'Cada persona se registra una sola vez. Para su segunda mascota, elige al propietario existente con «Usar a …» (o con «Nueva mascota para …» desde la búsqueda) en lugar de escribirlo de nuevo.',
          },
          {
            tone: 'info',
            text: 'Un mismo teléfono puede ser de varias personas (por ejemplo, el de la casa). Si la sugerencia no es la persona que tienes enfrente, ignórala y sigue llenando sus datos.',
          },
        ],
      },
      {
        title: 'Hoy',
        body: [
          'Igual que con un paciente existente: quién lo trae, emergencia, motivo y nota. Presiona «Guardar y agregar a la cola» y la app crea el expediente y el turno a la vez.',
          'El motivo que marques aquí llega ya marcado a la consulta, y de él depende qué campos se piden para cerrarla.',
        ],
        image: { name: '08-nuevo-paciente-hoy', alt: 'Tercer paso del registro: la visita de hoy y el botón Guardar y agregar a la cola' },
        marks: ['«Emergencia», si necesita atención inmediata.', '«Motivo» de la visita.', '«Guardar y agregar a la cola».'],
        notes: [
          {
            tone: 'warning',
            title: 'Si aparece «¿Es alguno de estos?»',
            text: 'Al guardar, la app encontró a alguien con el mismo teléfono o DUI (si no usaste la sugerencia del paso anterior), o una mascota muy parecida. Si es la misma persona, elige «Usar a…»; si es la misma mascota, «Es esta → agregar a la cola». Solo si de verdad es otra, continúa con «No, es otra persona · Guardar» o «No, es otra mascota · Guardar».',
          },
          {
            tone: 'info',
            title: '¿Lo registraste por error?',
            text: 'En la pantalla del turno, «Deshacer» te deja elegir «Quitar y eliminar el paciente (registro por error)». Solo se puede mientras el paciente no tenga atenciones.',
          },
        ],
      },
    ],
  },
  {
    id: 'expedientes',
    title: 'Consultar el expediente de un paciente',
    intro: 'Para ver los datos y el historial de un paciente sin agregarlo a la cola.',
    audience: 'Todo el personal',
    anyPermission: ['patients:read'],
    steps: [
      {
        title: 'Abre «Expedientes» y busca',
        body: [
          'Es el mismo buscador de «Llegada»: escribe el nombre de la mascota, el del propietario, el teléfono o el nº de expediente. El cursor ya está en la caja.',
          'Toca la mascota y se abre su expediente: sus datos, la última consulta y el historial clínico. No se agrega a la cola.',
        ],
        notes: [
          {
            tone: 'info',
            title: '¿Es un paciente nuevo?',
            text: 'Aquí solo se consultan expedientes. Los pacientes nuevos se registran en «Llegada» con «Registrar nuevo paciente».',
          },
        ],
      },
      {
        title: 'Descarga el expediente en PDF',
        body: [
          'En el expediente, presiona «Descargar expediente (PDF)». Mientras se prepara, el botón dice «Generando PDF…»; después el archivo se descarga y lo puedes imprimir o guardar.',
          'Incluye los datos del paciente, el propietario con su teléfono completo (en pantalla se ve oculto) y los «Datos adicionales del paciente» con las preguntas tal como se respondieron.',
        ],
        notes: [
          {
            tone: 'info',
            anyPermission: ['consultations:read'],
            text: 'También incluye el historial clínico, de la consulta más reciente a la más antigua: signos vitales, motivos, notas SOAP, examen físico y las preguntas del formulario. Solo entran las consultas cerradas: un borrador aparece cuando lo cierras.',
          },
          {
            tone: 'info',
            nonePermission: ['consultations:read'],
            text: 'El historial clínico no se incluye: tu usuario no tiene permiso para ver consultas. El PDF lo dice en su lugar.',
          },
          {
            tone: 'warning',
            title: 'Es un documento confidencial',
            text: 'Tiene datos del paciente y de su propietario, con su teléfono completo. Guárdalo y compártelo solo con quien deba verlo.',
          },
        ],
      },
    ],
  },
  {
    id: 'cola',
    title: 'Atender la cola',
    intro: 'La cola del día: quién espera, a quién llamar y cómo iniciar la atención.',
    audience: 'Todo el personal',
    anyPermission: ['queue:manage'],
    steps: [
      {
        title: 'Revisa la cola de hoy',
        body: [
          'Al abrir la cola ves todo el día: primero los pacientes en espera (las emergencias arriba, después el orden de llegada), luego los que están en atención y al final los atendidos. La lista se actualiza sola cada pocos segundos, así que varias personas pueden trabajar en ella a la vez.',
          'Para ver solo un grupo, toca «En espera», «En atención» o «Atendidos». Tócalo otra vez para volver a ver todos.',
        ],
        image: { name: '09-cola', alt: 'Cola de hoy con una emergencia al inicio y cinco pacientes en espera' },
        marks: [
          '«Llamar siguiente» llama al primero de la lista y te dice quién es.',
          'Los filtros: «En espera», «En atención» y «Atendidos». Debajo, «No se presentaron» y «Cancelados», que no aparecen en la lista completa.',
          'Toca un paciente para ver su detalle y sus acciones.',
        ],
        notes: [
          {
            tone: 'info',
            text: 'Cada fila muestra el turno, el motivo, la nota de recepción y cuánto lleva esperando. «2.ª vez hoy» indica un segundo turno el mismo día.',
          },
          {
            tone: 'info',
            title: '¿Saliste del expediente de un paciente en atención?',
            text: 'Vuelve a la cola: lo encuentras en el grupo «En atención». Tócalo y presiona «Ver expediente» para continuar.',
          },
        ],
      },
      {
        title: 'Llama al paciente e inicia la atención',
        body: [
          'Al tocar un paciente se abre su detalle: a la derecha en computadora, como una hoja desde abajo en el teléfono. Cuando el paciente pase al consultorio, presiona «Iniciar atención»: se abre su expediente y el turno pasa a «En atención».',
        ],
        image: { name: '10-cola-detalle', alt: 'Detalle de un turno con las acciones Iniciar atención, Llamar, mover y cancelar' },
        marks: [
          '«Iniciar atención» abre el expediente.',
          '«Llamar» lo marca como llamado. Si no responde, usa «No responde» o «Devolver a la cola».',
          '«Subir», «Bajar» y «Pasar al frente» cambian su lugar en la fila.',
          '«Marcar emergencia» lo pasa al grupo de emergencias; «Quitar emergencia» lo devuelve a su lugar.',
          '«No se presentó» y «Cancelar turno» lo sacan de la espera.',
        ],
        notes: [
          {
            tone: 'warning',
            title: 'Estas acciones no piden confirmación',
            text: '«Cancelar turno» y «No se presentó» se aplican al instante. Se pueden revertir: abre «Cancelados» o «No se presentaron», toca al paciente y usa «Restaurar» o «Reintegrar».',
          },
          {
            tone: 'info',
            title: '¿Iniciaste la atención por error?',
            text: 'En «En atención», abre el turno y presiona «Devolver a la cola». Solo puede hacerlo quien atiende al paciente en ese momento; si es otra persona, pídeselo a ella o a la administración.',
            nonePermission: ['queue:supervise'],
          },
          {
            tone: 'info',
            title: 'Para administración',
            text: 'Puedes usar «Devolver a la cola» y «Marcar como atendido» en atenciones que lleva otra persona, por ejemplo si dejó su turno abierto al irse.',
            anyPermission: ['queue:supervise'],
          },
        ],
      },
      {
        title: 'Releva a otro veterinario o reabre una atención',
        body: [
          'En «En atención» cada fila dice quién atiende al paciente («Atiende: …»). Si otro veterinario tiene que irse y tú continúas, abre el turno y presiona «Tomar la consulta»: desde ese momento la atención queda a tu nombre y puedes continuarla, marcarla como atendida o devolverla a la cola.',
          'Si marcaste a un paciente como atendido antes de tiempo, ábrelo en «Atendidos» (o en su expediente) y presiona «Reabrir atención». Vuelve a «En atención» a tu nombre.',
        ],
        notes: [
          {
            tone: 'info',
            title: 'Todo relevo queda registrado',
            text: '«Tomar la consulta» y «Reabrir atención» quedan en la bitácora con quién lo hizo y a qué hora, y la fila muestra siempre quién atiende ahora. No hace falta pedirle permiso a quien la llevaba.',
          },
          {
            tone: 'warning',
            title: 'Reabrir la atención no reabre la consulta clínica',
            text: '«Reabrir atención» solo devuelve el turno a «En atención», y solo el mismo día. Si la consulta clínica ya estaba cerrada, sigue cerrada y en solo lectura.',
            anyPermission: ['consultations:read'],
          },
        ],
      },
      {
        title: 'Descarga el resumen del día',
        body: [
          'Al final de la cola, presiona «Resumen del día (PDF)». Descarga un PDF con los totales del día y una tabla por estado (atendidos, en atención, en espera, no se presentaron, cancelados): turno, hora de llegada, paciente, propietario, motivos y quién lo atendió. Las emergencias aparecen marcadas con la palabra «Emergencia».',
          'Es el día de hoy tal como está en ese momento: si lo descargas antes del cierre, los que siguen en espera aparecen en espera.',
        ],
      },
    ],
    notes: [
      {
        tone: 'warning',
        title: 'Al terminar el día',
        text: 'Los turnos que quedaron en espera pasan solos a «No se presentó» y los turnos de días anteriores ya no se pueden cambiar. Un turno atendido solo se puede reabrir el mismo día.',
      },
      {
        tone: 'info',
        title: '«Este turno cambió desde otro teléfono»',
        text: 'Otra persona movió la cola mientras la veías. La app actualiza la lista y no llama a nadie distinto sin avisarte: revisa y repite la acción.',
      },
    ],
  },
  {
    id: 'consulta',
    title: 'Expediente y consulta clínica',
    intro: 'Del expediente al cierre de la consulta: registra el motivo, las notas SOAP, las vacunas o el antiparasitario aplicados, el próximo control, los signos vitales y el examen físico.',
    audience: 'Personal clínico',
    anyPermission: ['consultations:read'],
    steps: [
      {
        title: 'Revisa el expediente',
        body: [
          '«Iniciar atención» te trae aquí. Ves los datos del paciente, la atención de hoy (turno, motivo y quién lo trae), el propietario y la última consulta.',
          'Si sales del expediente, puedes volver desde «Continuar atención» en la cola, desde la búsqueda o desde «Ver expediente»: mientras la atención siga abierta, la ficha la muestra con sus botones.',
          'Si otra persona lleva la atención, en lugar de «Marcar como atendido» verás «Tomar la consulta».',
        ],
        image: { name: '11-expediente', alt: 'Expediente del paciente con la atención de hoy, el propietario y la última consulta' },
        marks: [
          '«Continuar borrador»: abre la consulta de esta atención. Se crea al presionar «Iniciar atención», así que lo que escribas ya tiene dónde guardarse.',
          '«Marcar como atendido», cuando termines con el paciente.',
          '«Devolver a la cola», si iniciaste la atención por error.',
        ],
        notes: [
          {
            tone: 'info',
            title: 'Cada atención tiene su consulta',
            text: '«Iniciar atención» crea la consulta en «Borrador». Si devuelves al paciente a la cola, el borrador se conserva y continúa cuando vuelvas a iniciar la atención.',
          },
        ],
      },
      {
        title: 'Crea la consulta',
        body: [
          'Desde la cola no hace falta: la atención ya tiene su consulta («Continuar borrador»). «Nueva consulta» aparece en el expediente solo si la atención no tiene una, por ejemplo si la inició alguien sin permiso para escribir consultas (recepción). La consulta que crees mientras el paciente está en atención queda unida a esa atención, y «Marcar como atendido» la revisa y la cierra igual.',
          'También puedes crearla desde «Ver historial clínico»: lista las consultas del paciente, de la más reciente a la más antigua, y puedes filtrarlas por «Borradores» o «Cerradas».',
        ],
        image: { name: '12-historial-clinico', alt: 'Historial clínico del paciente con el botón Nueva consulta' },
        marks: ['«Nueva consulta». Quedarás como veterinario responsable y eso no se puede cambiar después.'],
      },
      {
        title: 'Llena el formulario',
        body: [
          'Arriba están los motivos de la visita, ya marcados con los que se eligieron en la llegada. Puedes cambiarlos: deciden qué secciones se muestran abiertas y qué campos se piden para cerrar.',
          'Con «Vacunas» se piden «Vacunas aplicadas» y el peso; con «Antiparasitario», «Antiparasitario aplicado» y el peso; con «Consulta», «Control», «Cirugía» o «Emergencia», el motivo, el diagnóstico y el plan; con «Prequirúrgica», además, peso, temperatura y frecuencias. Si eliges varios, se piden todos.',
          'Las secciones poco usuales para el motivo aparecen cerradas al final, con «Opcional». Ábrelas si necesitas anotar algo en ellas. Puedes guardar el borrador incompleto y terminarlo después.',
          'En «Seguimiento» anota la fecha del «Próximo control o próxima dosis», si le diste una al propietario.',
          'En el examen físico ningún sistema viene marcado: elige «Normal», «Anormal» o «No evaluado» solo en los que revisaste. «Anormal» abre un cuadro para los hallazgos.',
          'Al final están las preguntas que la clínica agregó al formulario (exámenes, resultado…). Las que dicen «Obligatorio para cerrar» también se piden para cerrar, sea cual sea el motivo.',
        ],
        image: { name: '13-consulta-formulario', alt: 'Formulario de consulta con los motivos de la visita, las notas SOAP, el seguimiento, los signos vitales y una sección cerrada' },
        marks: [
          '«Motivo de la visita»: viene con lo que se eligió en la llegada.',
          'Los campos que se piden para cerrar dicen «Obligatorio para cerrar».',
          '«Signos vitales»: acepta coma o punto decimal (38,5 o 38.5). Abajo marcas la «Coloración de mucosas» y el «% de deshidratación»; «Quitar selección» los deja sin registrar.',
          'Una sección poco usual para el motivo: cerrada, con «Opcional». Tócala para abrirla.',
        ],
        notes: [
          {
            tone: 'info',
            text: 'La app no marca valores fuera de rango en los signos vitales: solo valida que sean números. La interpretación es tuya.',
          },
        ],
      },
      {
        title: 'Guarda el borrador',
        body: [
          'En la consulta de una atención («Continuar borrador») no hay que guardar: lo que escribes se guarda solo un momento después, al salir de un campo, al cambiar de pestaña y antes de ir a otra pantalla. La app muestra «Borrador guardado» con la hora. «Guardar cambios» guarda al instante.',
          'En una consulta nueva creada desde el historial, presiona «Guardar borrador» al final del formulario. La app confirma con la hora en que se guardó y te lleva al detalle de la consulta.',
          'Si ya terminaste la consulta, no hace falta guardar el borrador primero: presiona «Cerrar consulta» en este mismo formulario (mira el paso “Cierra la consulta”).',
        ],
        image: { name: '14-consulta-guardar', alt: 'Final del formulario de consulta con los botones Guardar borrador y Cerrar consulta' },
        marks: ['«Guardar borrador».', '«Cerrar consulta», si ya terminaste.'],
        notes: [
          {
            tone: 'warning',
            title: 'Una consulta nueva no se guarda sola',
            text: 'Hasta que presionas «Guardar borrador» por primera vez, lo escrito solo está en la pantalla. Si intentas salir con cambios pendientes, la app te pregunta antes de descartarlos; el botón «atrás» del navegador no pregunta.',
          },
        ],
      },
      {
        title: 'Completa el borrador cuando haga falta',
        body: [
          'Mientras la consulta esté en «Borrador», cualquier persona con permiso puede completarla desde su detalle con «Editar borrador». Guarda con «Guardar cambios».',
          'El detalle muestra el «Motivo de la visita», los signos vitales con las mucosas y la deshidratación, y, si los anotaste, el bloque «Aplicaciones y seguimiento» con las vacunas, el antiparasitario y el próximo control.',
        ],
        image: { name: '15-consulta-borrador', alt: 'Detalle de una consulta en borrador con el motivo de la visita y el botón Editar borrador' },
        marks: ['«Editar borrador» abre de nuevo el formulario.', '«Motivo de la visita».'],
        notes: [
          {
            tone: 'info',
            title: '«Hay cambios más recientes»',
            text: 'Otra persona guardó la misma consulta antes que tú. Copia lo que necesites y presiona «Cargar versión actual»: los cambios de tu formulario se descartan.',
          },
          {
            tone: 'warning',
            title: '«La consulta se cerró desde otra pantalla»',
            text: 'Alguien la cerró (por ejemplo, con «Marcar como atendido» en la cola) con lo que estaba guardado. Lo que escribiste después sigue en el formulario pero no quedó en la consulta: cópialo antes de salir.',
          },
        ],
      },
      {
        title: 'Cierra la consulta',
        body: [
          'En el formulario de la consulta (nueva o en edición), presiona «Cerrar consulta» y confirma con «Sí, cerrar consulta». Si falta algún campo que pide el motivo de la visita, la app te dice cuál y te devuelve al formulario.',
          'O, en la consulta de una atención, presiona «Marcar como atendido» (en el formulario, en el expediente o en la cola): guarda lo que falte, cierra la consulta y saca al paciente de la cola, todo junto. Si falta algún campo obligatorio, no cambia nada: la app te dice cuáles faltan y, en el formulario, te lleva al primero.',
          'Si lo marcaste antes de tiempo, «Reabrir atención» lo devuelve a «En atención» el mismo día; su consulta ya cerrada no cambia.',
        ],
        image: { name: '16-cerrar-consulta', alt: 'Diálogo de confirmación para cerrar la consulta' },
        marks: ['«Sí, cerrar consulta». Los cambios sin guardar se guardan en el mismo cierre.'],
        notes: [
          {
            tone: 'warning',
            title: 'Cerrar es irreversible',
            text: 'Una consulta cerrada queda en solo lectura: no se puede editar, reabrir ni volver a borrador. Revisa antes de confirmar.',
          },
        ],
      },
      {
        title: 'Imprime una consulta',
        body: [
          'En el detalle de una consulta cerrada, presiona «Imprimir consulta». Descarga un PDF con el paciente, todo lo registrado en esa consulta y una línea para la firma y el sello del médico veterinario.',
          'Un borrador no se imprime: el botón aparece cuando cierras la consulta.',
          'Para todo el historial a la vez, usa «Descargar expediente (PDF)» en el expediente.',
        ],
      },
    ],
  },
  {
    id: 'administracion',
    title: 'Administración: usuarios, formularios y bitácora',
    intro: 'Crear cuentas, cambiar roles, enviar enlaces de contraseña, ajustar los formularios del expediente y revisar quién cambió qué.',
    audience: 'Administración',
    anyPermission: ['users:read', 'audit:read', 'forms:manage'],
    steps: [
      {
        title: 'Consulta la lista de usuarios',
        anyPermission: ['users:read'],
        body: [
          'En «Usuarios» ves a todo el personal con su rol y su estado. Toca un nombre para editarlo.',
        ],
        image: { name: '18-usuarios', alt: 'Lista de usuarios con nombre, correo, rol y estado' },
        marks: ['«Nuevo usuario».', 'Busca por nombre o correo, o filtra por «Activos» e «Inactivos».'],
      },
      {
        title: 'Crea un usuario',
        anyPermission: ['users:manage'],
        body: [
          'Escribe su nombre completo y su correo, elige el rol y presiona «Crear usuario». La persona recibe una invitación por correo para crear su propia contraseña: nadie más la conoce.',
        ],
        image: { name: '19-nuevo-usuario', alt: 'Formulario Nuevo usuario con nombre, correo y rol' },
        marks: [
          '«Rol»: «Administración» tiene acceso completo; «Médico veterinario» atiende pacientes, cola y consultas.',
          '«Crear usuario» envía la invitación.',
        ],
        notes: [
          {
            tone: 'info',
            text: 'La invitación vence a las 48 horas. Si no la usó a tiempo, reenvíala desde la tarjeta «Contraseña» del usuario; la anterior deja de servir.',
          },
        ],
      },
      {
        title: 'Edita, restablece o desactiva',
        anyPermission: ['users:manage'],
        body: [
          'La página de cada usuario tiene tres tarjetas: sus datos y rol, su contraseña y su acceso.',
        ],
        image: { name: '20-editar-usuario', alt: 'Página de un usuario con las tarjetas Datos del usuario, Contraseña y Acceso' },
        marks: [
          '«Guardar cambios» aplica el nombre y el rol. Los cambios de rol quedan en la bitácora.',
          '«Enviar enlace para restablecer»: la persona elige una nueva contraseña desde su correo.',
          '«Desactivar usuario»: ya no podrá iniciar sesión y se cierran sus sesiones. Puedes reactivarlo después.',
        ],
        notes: [
          {
            tone: 'warning',
            title: 'Los usuarios no se eliminan',
            text: 'Se desactivan: su historial y sus registros se conservan. No puedes desactivar tu propia cuenta ni cambiar tu propio rol, y siempre debe quedar al menos una persona activa que pueda gestionar usuarios.',
          },
        ],
      },
      {
        title: 'Ajusta los formularios del expediente',
        anyPermission: ['forms:manage'],
        body: [
          'En «Formularios» eliges «Consulta» (las preguntas al final de cada consulta) o «Datos del paciente» (la tarjeta «Datos adicionales del paciente» del expediente) y presionas «Editar».',
          'Con «Agregar pregunta» eliges el tipo de respuesta (opción única, casillas, número, fecha, sí/no, texto) y si es obligatoria. Puedes reordenar, duplicar y «Retirar» preguntas. Los cambios se guardan solos, pero nadie los ve hasta que presionas «Publicar» y confirmas con «Publicar versión».',
          'Las consultas y los pacientes ya registrados conservan las preguntas y opciones con que se llenaron: cambiar el texto de una pregunta no cambia lo que ya está escrito.',
          'Una consulta ya empezada sigue con el formulario que tenía al empezar, también para cerrarla: una pregunta nueva, aunque sea «Obligatorio para cerrar», se pide en las consultas que empiecen después de publicarla.',
        ],
        notes: [
          {
            tone: 'info',
            title: 'Retirar no borra respuestas',
            text: 'Una pregunta retirada deja de pedirse, pero sus respuestas anteriores se siguen viendo. La puedes volver a poner desde «Preguntas retiradas».',
          },
        ],
      },
      {
        title: 'Revisa la bitácora',
        anyPermission: ['audit:read'],
        body: [
          'La «Bitácora» registra cada creación, edición, desactivación, cambio de rol, inicio de sesión (también los fallidos) y cambio de contraseña, con quién lo hizo y cuándo. Las horas son de El Salvador.',
          '«Descargar PDF» descarga lo que estás viendo, con los mismos filtros y el mismo orden, en todas sus páginas (hasta 1 000 registros; si hay más, el PDF te pide acotar las fechas). Muestra los cambios igual que la pantalla.',
        ],
        image: { name: '21-bitacora', alt: 'Bitácora con filtros por usuario, tipo de registro y fechas' },
        marks: [
          'Filtra por usuario, tipo de registro, ID o fechas y presiona «Filtrar».',
          '«Ver cambios» muestra el valor de antes y el de después de cada campo. Las preguntas de los formularios se leen con el texto que tenían cuando se respondieron.',
        ],
        notes: [
          {
            tone: 'info',
            text: 'Los filtros quedan en la dirección de la página: puedes guardarla o compartirla con otra persona de administración. La bitácora no se puede editar ni borrar.',
          },
        ],
      },
    ],
  },
]
