'use client'

import { useState, type ReactNode } from 'react'

import {
  ActionRowButton,
  ActionRowLink,
  ActionRowList,
  ActionRowNumber,
  ActionRowStatic,
  Alert,
  Avatar,
  AlertLink,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  Choice,
  ChoiceGroup,
  DescriptionList,
  Dialog,
  Disclosure,
  EmptyState,
  Field,
  Icon,
  ICON_NAMES,
  IconButton,
  IconButtonLink,
  InlineMessage,
  Input,
  LiveAlert,
  LoadingState,
  PageHeader,
  PageSection,
  Pagination,
  PasswordInput,
  SearchInput,
  SegmentedControl,
  Select,
  CardSkeleton,
  FormSkeleton,
  ListSkeleton,
  PageHeaderSkeleton,
  Skeleton,
  SkeletonRegion,
  SkeletonText,
  TableSkeleton,
  ToolbarSkeleton,
  SortableHeader,
  SortSheet,
  sortRows,
  StatGroup,
  Stepper,
  Switch,
  Table,
  TabNav,
  Textarea,
  Toast,
  type LiveAlertMessage,
  type SortField,
  type SortValue,
} from '@/components/ui'
import { uiCopy } from '@/i18n/es/ui'
import { SpeciesIcon } from '@/components/SpeciesIcon'
import { ROUTES } from '@/lib/routes'

import styles from './component-catalog.module.scss'

const SECTIONS = [
  ['buttons', 'Button'],
  ['icon-buttons', 'IconButton e Icon'],
  ['fields', 'Field e inputs'],
  ['choices', 'Choice, ChoiceGroup y Switch'],
  ['feedback', 'Alert, InlineMessage y Toast'],
  ['badges', 'Badge y Avatar'],
  ['cards', 'Card, DescriptionList, PageSection y Disclosure'],
  ['stats', 'StatGroup'],
  ['rows', 'ActionRow y ActionRowList'],
  ['stepper', 'Stepper'],
  ['navigation', 'PageHeader, tabs y Pagination'],
  ['table', 'Table'],
  ['sorting', 'SortableHeader y SortSheet'],
  ['states', 'EmptyState, LoadingState y esqueletos'],
  ['dialog', 'Dialog'],
] as const

type DemoSortKey = 'name' | 'species' | 'arrivedAt'

const DEMO_SORT_FIELDS: SortField<DemoSortKey>[] = [
  { key: 'name', label: 'Paciente' },
  { key: 'species', label: 'Especie' },
  { key: 'arrivedAt', label: 'Llegada', defaultDirection: 'desc', directionLabels: uiCopy.sort.chronological },
]

const DEMO_SORT_ROWS = [
  { id: 1, name: 'Luna', species: 'Felino', arrivedAt: '08:10' },
  { id: 2, name: 'Ámbar', species: 'Canino', arrivedAt: '09:45' },
  { id: 3, name: 'Coco', species: 'Canino', arrivedAt: '08:55' },
]

function Section({ id, title, description, children }: { id: string; title: string; description: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={styles.section}>
      <h2 id={`${id}-title`} className={styles.section__title}>
        {title}
      </h2>
      <p className={styles.section__description}>{description}</p>
      {children}
    </section>
  )
}

/** One labelled example: the code to write on top, the rendered result below. */
function Demo({ code, children, wide = false }: { code: string; children: ReactNode; wide?: boolean }) {
  return (
    <figure className={`${styles.demo} ${wide ? styles['demo--wide'] : ''}`}>
      <figcaption>
        <code className={styles.demo__code}>{code}</code>
      </figcaption>
      <div className={styles.demo__stage}>{children}</div>
    </figure>
  )
}

export function ComponentCatalog() {
  const [search, setSearch] = useState('cop')
  const [notes, setNotes] = useState('Vómitos desde ayer, sin fiebre.')
  const [species, setSpecies] = useState('canino')
  const [reasons, setReasons] = useState<string[]>(['vacunas'])
  const [emergency, setEmergency] = useState(true)
  const [view, setView] = useState<'waiting' | 'attended'>('waiting')
  const [queueView, setQueueView] = useState<'waiting' | 'care' | 'done' | 'no-show' | null>('waiting')
  const [theme, setTheme] = useState<'light' | 'system' | 'dark'>('system')
  const [pressed, setPressed] = useState(true)
  const [selectedRow, setSelectedRow] = useState(1)
  const [dialog, setDialog] = useState<'confirm' | 'form' | 'sheet' | null>(null)
  const [sort, setSort] = useState<SortValue<DemoSortKey>>({ key: 'name', direction: 'asc' })
  const sortedRows = sortRows(DEMO_SORT_ROWS, sort, (row, key) => row[key])
  const [step, setStep] = useState(0)
  const [status, setStatus] = useState<LiveAlertMessage | null>({ tone: 'success', message: 'Borrador guardado.' })

  return (
    <div className={styles.catalog}>
      <PageHeader
        title="Componentes"
        description={
          <>
            Componentes compartidos de <code>@/components/ui</code> con todas sus variantes. Guía de uso en{' '}
            <code>src/components/ui/README.md</code>.
          </>
        }
      />

      <nav aria-label="Secciones" className={styles.toc}>
        {SECTIONS.map(([id, title]) => (
          <a key={id} href={`#${id}`}>
            {title}
          </a>
        ))}
      </nav>

      <Section
        id="buttons"
        title="Button / ButtonLink"
        description="Una sola acción primaria por vista. ButtonLink cuando la acción navega. Las acciones destructivas son ghost con confirmación, nunca rojas."
      >
        <div className={styles.grid}>
          <Demo code='variant="primary"'>
            <Button>Guardar</Button>
          </Demo>
          <Demo code='variant="secondary"'>
            <Button variant="secondary">Llamar</Button>
          </Demo>
          <Demo code='variant="accent"'>
            <Button variant="accent">Más información</Button>
          </Demo>
          <Demo code='variant="ghost"'>
            <Button variant="ghost">Cancelar turno</Button>
          </Demo>
          <Demo code='variant="text"'>
            <Button variant="text">Ver expediente</Button>
          </Demo>
          <Demo code='tone="alert"'>
            <Button variant="secondary" tone="alert" iconStart="warning">
              Marcar emergencia
            </Button>
          </Demo>
          <Demo code='size="sm" | "md" | "lg"' wide>
            <div className={styles.row}>
              <Button size="sm" variant="secondary">
                Pequeño
              </Button>
              <Button size="md" variant="secondary">
                Mediano
              </Button>
              <Button size="lg">Grande</Button>
            </div>
          </Demo>
          <Demo code="iconStart / iconEnd">
            <div className={styles.row}>
              <Button variant="secondary" iconStart="plus">
                Nuevo usuario
              </Button>
              <Button variant="ghost" iconEnd="arrow-right">
                Siguiente
              </Button>
            </div>
          </Demo>
          <Demo code="loading / disabled">
            <div className={styles.row}>
              <Button loading>Guardando…</Button>
              <Button disabled>Guardar</Button>
              <Button variant="secondary" disabled>
                Subir
              </Button>
            </div>
          </Demo>
          <Demo code="aria-pressed (toggle)">
            <Button variant="ghost" size="sm" aria-pressed={pressed} iconStart={pressed ? 'check' : undefined} onClick={() => setPressed((p) => !p)}>
              Vista previa
            </Button>
          </Demo>
          <Demo code="fullWidth raised size=&quot;lg&quot;" wide>
            <Button size="lg" fullWidth raised iconStart="speaker">
              Llamar siguiente: Turno 4
            </Button>
          </Demo>
          <Demo code="<ButtonLink href>">
            <ButtonLink href={ROUTES.arrival} variant="secondary" iconStart="arrow-left">
              Volver a llegada
            </ButtonLink>
          </Demo>
        </div>
      </Section>

      <Section
        id="icon-buttons"
        title="IconButton / Icon"
        description="IconButton exige label (aria-label). Icon es decorativo por defecto; pasa label solo si el ícono es el único portador del significado."
      >
        <div className={styles.grid}>
          <Demo code='variant="plain"'>
            <div className={styles.row}>
              <IconButton icon="close" label="Cerrar" />
              <IconButton icon="more" label="Más opciones" />
            </div>
          </Demo>
          <Demo code='variant="outlined" size="sm"'>
            <div className={styles.row}>
              <IconButton icon="arrow-up" label="Subir pregunta" variant="outlined" size="sm" />
              <IconButton icon="arrow-down" label="Bajar pregunta" variant="outlined" size="sm" />
              <IconButton icon="trash" label="Quitar pregunta" variant="outlined" size="sm" />
            </div>
          </Demo>
          <Demo code='<IconButtonLink variant="tint">'>
            <div className={styles.row}>
              <IconButtonLink href={ROUTES.arrival} icon="plus" variant="tint" label="Agregar a Canela a la cola" />
            </div>
          </Demo>
          <Demo code='variant="on-brand"'>
            <div className={styles.brand} data-surface="brand">
              <IconButton icon="more" label="Más opciones" variant="on-brand" />
            </div>
          </Demo>
          <Demo code="<Icon name>" wide>
            <ul className={styles.icons}>
              {ICON_NAMES.map((name) => (
                <li key={name}>
                  <Icon name={name} size={24} />
                  <code>{name}</code>
                </li>
              ))}
            </ul>
          </Demo>
        </div>
      </Section>

      <Section
        id="fields"
        title="Field + Input / PasswordInput / Textarea / Select / SearchInput"
        description="Field pone la etiqueta, la ayuda y el error, y conecta id, aria-describedby y aria-invalid con el control de adentro. Marca «(opcional)» en los pocos campos opcionales."
      >
        <div className={styles.grid}>
          <Demo code="<Field label><Input /></Field>">
            <Field label="Nombre completo">
              <Input defaultValue="Marta Alicia Henríquez" autoComplete="name" />
            </Field>
          </Demo>
          <Demo code="optional hint">
            <Field label="Correo" optional hint="Para enviar recordatorios de vacunas.">
              <Input type="email" placeholder="nombre@correo.com" />
            </Field>
          </Demo>
          <Demo code="error">
            <Field label="Teléfono" error="Escribe 8 dígitos.">
              <Input type="tel" defaultValue="7012" inputMode="tel" />
            </Field>
          </Demo>
          <Demo code="requirement / disabled">
            <Field label="Diagnóstico" requirement="Obligatorio para cerrar">
              <Input disabled defaultValue="Gastroenteritis" />
            </Field>
          </Demo>
          <Demo code="<PasswordInput />">
            <Field label="Contraseña" hint="Mínimo 8 caracteres.">
              <PasswordInput defaultValue="cambia-esta-clave" />
            </Field>
          </Demo>
          <Demo code='<Input suffix="kg" suffixLabel="en kilogramos" />'>
            <Field label="Peso">
              <Input inputMode="decimal" defaultValue="12,4" suffix="kg" suffixLabel="en kilogramos" />
            </Field>
          </Demo>
          <Demo code='<Field layout="row"> (escritorio)'>
            <Field layout="row" label="Temperatura">
              <Input inputMode="decimal" defaultValue="38,6" suffix="°C" suffixLabel="en grados Celsius" />
            </Field>
          </Demo>
          <Demo code='<Input type="date" />'>
            <Field label="Fecha de nacimiento" optional>
              <Input type="date" defaultValue="2021-05-14" />
            </Field>
          </Demo>
          <Demo code="<Select>">
            <Field label="Rol">
              <Select defaultValue="vet">
                <option value="admin">Administración</option>
                <option value="vet">Médico veterinario</option>
              </Select>
            </Field>
          </Demo>
          <Demo code="<Textarea showCount maxLength>" wide>
            <Field label="S — Anamnesis" hint="Lo que refiere el propietario.">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} showCount />
            </Field>
          </Demo>
          <Demo code="<SearchInput onClear> + hideLabel" wide>
            <Field label="Buscar paciente o propietario" hideLabel>
              <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} onClear={() => setSearch('')} placeholder="Nombre, propietario o teléfono" />
            </Field>
          </Demo>
        </div>
      </Section>

      <Section
        id="choices"
        title="Choice / ChoiceGroup / Switch"
        description="Radios y checkboxes nativos con tres apariencias. Agrupa siempre en ChoiceGroup (fieldset + legend)."
      >
        <div className={styles.grid}>
          <Demo code='appearance="chip" type="radio"' wide>
            <ChoiceGroup legend="Especie">
              {['canino', 'felino', 'otro'].map((value) => (
                <Choice key={value} type="radio" name="species" appearance="chip" label={value[0].toUpperCase() + value.slice(1)} checked={species === value} onChange={() => setSpecies(value)} />
              ))}
            </ChoiceGroup>
          </Demo>
          <Demo code='appearance="tile" type="checkbox" + error' wide>
            <ChoiceGroup legend="Motivo de la visita" error={reasons.length === 0 ? 'Elige al menos un motivo.' : undefined}>
              {[
                ['vacunas', 'Vacunas'],
                ['consulta', 'Consulta general'],
                ['control', 'Control', 'Revisión de un tratamiento'],
              ].map(([value, label, description]) => (
                <Choice
                  key={value}
                  type="checkbox"
                  label={label}
                  description={description}
                  checked={reasons.includes(value)}
                  onChange={() => setReasons((r) => (r.includes(value) ? r.filter((v) => v !== value) : [...r, value]))}
                />
              ))}
            </ChoiceGroup>
          </Demo>
          <Demo code='size="sm" (36px con mouse)'>
            <ChoiceGroup legend="Ojos">
              <Choice type="radio" name="demo-exam" size="sm" label="Normal" defaultChecked />
              <Choice type="radio" name="demo-exam" size="sm" label="Anormal" />
              <Choice type="radio" name="demo-exam" size="sm" label="No evaluado" />
            </ChoiceGroup>
          </Demo>
          <Demo code='appearance="plain" layout="column"'>
            <ChoiceGroup legend="Opciones de la pregunta" layout="column" optional>
              <Choice type="checkbox" appearance="plain" label="Obligatoria" defaultChecked />
              <Choice type="checkbox" appearance="plain" label="Mostrar en el resumen" />
              <Choice type="checkbox" appearance="plain" label="Retirada" disabled />
            </ChoiceGroup>
          </Demo>
          <Demo code='appearance="row" layout="column" legendHidden'>
            <ChoiceGroup legend="Turno" layout="column" legendHidden>
              <Choice type="radio" name="demo-shift" appearance="row" label="Mañana" defaultChecked />
              <Choice type="radio" name="demo-shift" appearance="row" label="Tarde" />
            </ChoiceGroup>
          </Demo>
          <Demo code='<Switch tone="alert" onDescription>'>
            <Switch label="Emergencia" onDescription="Pasa al frente de la cola." tone="alert" checked={emergency} onChange={setEmergency} />
          </Demo>
          <Demo code='<Switch appearance="plain">'>
            <Switch label="Mostrar preguntas retiradas" appearance="plain" checked={!emergency} onChange={(v) => setEmergency(!v)} />
          </Demo>
        </div>
      </Section>

      <Section
        id="feedback"
        title="Alert / LiveAlert / InlineMessage / Toast"
        description="Ícono + texto, nunca solo color. El rojo es para alertas clínicas y errores reales."
      >
        <div className={styles.grid}>
          {(['info', 'success', 'warning', 'error'] as const).map((tone) => (
            <Demo key={tone} code={`<Alert tone="${tone}">`}>
              <Alert tone={tone} title={tone === 'error' ? 'No se pudo guardar' : undefined}>
                {
                  {
                    info: 'Vista previa: así verá el formulario el médico.',
                    success: 'Firulais está en la cola.',
                    warning: 'Toby ya está en la cola (turno 3).',
                    error: 'Revisa tu conexión e inténtalo otra vez.',
                  }[tone]
                }
              </Alert>
            </Demo>
          ))}
          <Demo code='<AlertLink tone="error" href>'>
            <AlertLink href={ROUTES.queue} tone="error" icon="warning" title="1 emergencia en espera">
              Rocky · Turno 9 · desde las 10:20 a. m.
            </AlertLink>
          </Demo>
          <Demo code='<AlertLink tone="warning" icon="clock">'>
            <AlertLink href={ROUTES.queue} tone="warning" icon="clock" title="1 consulta de días anteriores sigue sin cerrar" />
          </Demo>
          <Demo code="actions raised" wide>
            <Alert tone="warning" raised title="Otra persona cambió la cola" actions={<Button size="sm" variant="secondary">Actualizar</Button>}>
              El turno 2 ya fue llamado desde otro dispositivo.
            </Alert>
          </Demo>
          <Demo code="<LiveAlert alert>" wide>
            <div className={styles.stack}>
              <div className={styles.row}>
                <Button size="sm" variant="ghost" onClick={() => setStatus({ tone: 'info', message: 'Guardando…' })}>
                  Info
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setStatus({ tone: 'success', message: 'Borrador guardado.' })}>
                  Éxito
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setStatus({ tone: 'error', title: 'Faltan 2 datos', message: 'Completa el diagnóstico y el plan.' })}>
                  Error
                </Button>
              </div>
              <LiveAlert alert={status} />
            </div>
          </Demo>
          <Demo code='<InlineMessage tone>'>
            <div className={styles.stack}>
              <InlineMessage tone="success">Guardado</InlineMessage>
              <InlineMessage tone="error">No se pudo guardar. Reintenta.</InlineMessage>
              <InlineMessage tone="neutral">Actualizado hace 1 min</InlineMessage>
            </div>
          </Demo>
          <Demo code="<Toast action>">
            <div className={styles.stack}>
              <Toast action={<Button variant="text" size="sm">Deshacer</Button>}>Turno 3 marcado como no presentado.</Toast>
              <Toast tone="success">Turno 2 restaurado.</Toast>
            </div>
          </Demo>
        </div>
      </Section>

      <Section id="badges" title="Badge / Avatar" description="Etiqueta corta de estado o categoría. El texto dice el estado; el color solo lo refuerza.">
        <div className={styles.grid}>
          <Demo code='<Avatar name="Médico Dev" size="sm | md | lg" />'>
            <div className={styles.row}>
              <Avatar name="Médico Dev" size="sm" />
              <Avatar name="Admin Dev" />
              <Avatar name="Practicante" size="lg" />
            </div>
          </Demo>
          <Demo code='shape="pill"' wide>
            <div className={styles.row}>
              <Badge>En espera</Badge>
              <Badge tone="info">Llamado</Badge>
              <Badge tone="success">Atendido</Badge>
              <Badge tone="warning">Pendiente</Badge>
              <Badge tone="error" icon="warning">
                Emergencia
              </Badge>
            </div>
          </Demo>
          <Demo code='shape="square"'>
            <div className={styles.row}>
              <Badge shape="square" tone="warning" icon="edit">
                Borrador
              </Badge>
              <Badge shape="square" tone="success" icon="check">
                Cerrada
              </Badge>
            </div>
          </Demo>
          <Demo code='emphasis="solid"'>
            <div className={styles.row}>
              <Badge emphasis="solid" tone="error" icon="warning">
                Emergencia
              </Badge>
              <Badge emphasis="solid" tone="info">
                Nuevo
              </Badge>
            </div>
          </Demo>
        </div>
      </Section>

      <Section id="cards" title="Card / CardHeader / DescriptionList" description="Contenedores y pares clave/valor.">
        <div className={styles.grid}>
          <Demo code='<Card as="section"> + <CardHeader>' wide>
            <Card as="section" aria-labelledby="demo-card-title">
              <CardHeader titleId="demo-card-title" title="Datos y rol" description="Nombre y permisos de la cuenta." actions={<Button size="sm" variant="ghost" iconStart="edit">Editar</Button>} />
              <DescriptionList
                items={[
                  { term: 'Nombre', detail: 'Médico Dev' },
                  { term: 'Correo', detail: 'medico@example.com' },
                  { term: 'Rol', detail: 'Médico veterinario' },
                  { term: 'Teléfono', detail: null },
                ]}
              />
            </Card>
          </Demo>
          <Demo code='variant="recessed" padding="sm"'>
            <Card variant="recessed" padding="sm">
              <DescriptionList
                layout="inline"
                items={[
                  { term: 'Peso', detail: '12,4 kg' },
                  { term: 'Temperatura', detail: '38,5 °C' },
                  { term: 'Frecuencia cardiaca', detail: '96 lpm' },
                ]}
              />
            </Card>
          </Demo>
          <Demo code='padding="lg"'>
            <Card padding="lg">
              <CardHeader title="Sin acceso" description="Tu cuenta no tiene permiso para ver esta página." />
            </Card>
          </Demo>
          <Demo code='<CardHeader size="sm">'>
            <Card as="section" padding="sm" aria-labelledby="demo-owner-title">
              <CardHeader size="sm" titleId="demo-owner-title" title="Propietario" />
              <DescriptionList layout="inline" items={[{ term: 'Nombre', detail: 'Marta Alicia Henríquez' }, { term: 'Teléfono', detail: '••••-5512' }]} />
            </Card>
          </Demo>
          <Demo code='<PageSection title meta> + layout="tiles" + alert' wide>
            <PageSection title="Signos vitales" meta="Valores de ejemplo">
              <DescriptionList
                layout="tiles"
                items={[
                  { term: 'Peso', detail: '12,4 kg' },
                  { term: 'Temperatura', detail: '40,1 °C', alert: { tone: 'error', label: 'Fuera de rango' } },
                  { term: 'Fr. cardíaca', detail: '118 lpm', alert: { tone: 'warning', label: 'Alta' } },
                  { term: 'T.LL.C.', detail: null },
                ]}
              />
            </PageSection>
          </Demo>
          <Demo code='<Disclosure title description meta defaultOpen?>' wide>
            <Disclosure title="Examen físico por sistemas" description="Poco usual para este motivo" meta="Opcional">
              <p>Contenido que solo se llena si hace falta.</p>
            </Disclosure>
            <Disclosure title="Vacunas aplicadas" meta="Con datos" defaultOpen>
              <p>Abierto porque ya tiene datos.</p>
            </Disclosure>
          </Demo>
        </div>
      </Section>

      <Section id="stats" title="StatGroup" description="Números grandes con su etiqueta (lista de descripción), dentro de una Card. Texto neutro: un conteo que es alerta va en un Alert.">
        <div className={styles.grid}>
          <Demo code="<Card><StatGroup title stats footer /></Card>" wide>
            <Card as="section" aria-labelledby="demo-stats-title">
              <StatGroup
                title="Hoy en la clínica"
                titleId="demo-stats-title"
                stats={[
                  { label: 'En espera', value: 4 },
                  { label: 'En atención', value: 1 },
                  { label: 'Atendidos', value: 6 },
                ]}
                footer={
                  <>
                    <Icon name="clock" />
                    <span>
                      Espera más larga: <strong>38 min</strong>
                    </span>
                  </>
                }
              />
            </Card>
          </Demo>
        </div>
      </Section>

      <Section id="rows" title="ActionRowButton / ActionRowLink / ActionRowList" description="Filas tocables de 56px para listas: cola, resultados de búsqueda. ActionRowList las agrupa en una sola tarjeta con divisores.">
        <div className={styles.stack}>
          {[
            { turn: 1, name: 'Firulais', owner: 'Marta Alicia Henríquez', species: 'DOG' as const },
            { turn: 2, name: 'Toby', owner: 'José Martínez', species: 'DOG' as const, emergency: true },
            { turn: 3, name: 'Nube', owner: 'Ana López', species: 'CAT' as const },
          ].map((row) => (
            <ActionRowButton
              key={row.turn}
              aria-pressed={selectedRow === row.turn}
              onClick={() => setSelectedRow(row.turn)}
              accent={row.emergency ? 'alert' : 'none'}
              leading={<SpeciesIcon species={row.species} />}
              label={`Turno ${row.turn}, ${row.name}`}
              description={row.owner}
              trailing={row.emergency ? <Badge tone="error" icon="warning">Emergencia</Badge> : <Badge>En espera</Badge>}
            />
          ))}
          <ActionRowLink href={ROUTES.arrival} leading={<SpeciesIcon species="CAT" />} label="Copito" description="Expediente 2026-4 · Ana López" trailing={<Badge tone="info">En cola</Badge>} />
          <Demo code="<ActionRowList> + <ActionRowNumber> + labelMeta" wide>
            <ActionRowList>
              <ActionRowLink
                href={ROUTES.arrival}
                leading={<ActionRowNumber value={11} label="Turno" />}
                label="Canela"
                labelMeta="2026-2"
                description="Rosa Alvarado · 10:42 a. m."
                trailing={<Badge>En espera</Badge>}
              />
              <ActionRowLink
                href={ROUTES.arrival}
                leading={<ActionRowNumber value={9} label="Turno" tone="alert" />}
                label="Rocky"
                labelMeta="A-123"
                description="Douglas Flores · 10:20 a. m."
                trailing={<Badge tone="error" icon="warning">Emergencia</Badge>}
              />
            </ActionRowList>
          </Demo>
          <Demo code="<ActionRowStatic trailing={<IconButtonLink />}>" wide>
            <ActionRowList>
              <ActionRowStatic
                label="Toby"
                labelMeta="2026-9"
                description="Rosa Alvarado · 20 nov"
                trailing={<IconButtonLink href={ROUTES.arrival} icon="plus" variant="tint" label="Agregar a Toby a la cola" />}
              />
            </ActionRowList>
          </Demo>
        </div>
      </Section>

      <Section
        id="stepper"
        title="Stepper"
        description="Indicador de pasos de un formulario largo («Paso 1 de 3»). El paso actual lleva aria-current; los completados, ícono y texto. El formulario maneja el paso, los botones y el foco."
      >
        <div className={styles.grid}>
          <Demo code='<Stepper steps={["Mascota", "Propietario", "Hoy"]} current={step} />' wide>
            <div className={styles.stack}>
              <Stepper steps={['Mascota', 'Propietario', 'Hoy']} current={step} />
              <div className={styles.row}>
                <Button variant="secondary" iconStart="arrow-left" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>
                  Atrás
                </Button>
                <Button iconEnd="arrow-right" disabled={step === 2} onClick={() => setStep((value) => value + 1)}>
                  Siguiente
                </Button>
              </div>
            </div>
          </Demo>
        </div>
      </Section>

      <Section id="navigation" title="PageHeader / BackLink / SegmentedControl / TabNav / Pagination" description="Encabezado de pantalla y navegación dentro de una vista.">
        <div className={styles.grid}>
          <Demo code='<PageHeader eyebrow media>' wide>
            <PageHeader
              eyebrow="Expediente 2026-3"
              media={<SpeciesIcon species="DOG" />}
              title="Canela"
              description="Canino · Mestiza"
            />
          </Demo>
          <Demo code="<PageHeader back badges actions>" wide>
            <PageHeader
              back={{ href: ROUTES.admin.users, label: 'Usuarios' }}
              title="Médico Dev"
              description="medico@example.com"
              badges={<Badge shape="square" tone="success" icon="check">Activo</Badge>}
              actions={<Button variant="secondary" iconStart="edit">Editar</Button>}
            />
          </Demo>
          <Demo code='<SegmentedControl appearance="pills">' wide>
            <SegmentedControl
              label="Vista de la cola"
              value={view}
              onChange={setView}
              options={[
                { value: 'waiting', label: 'En espera', count: 3 },
                { value: 'attended', label: 'Atendidos', count: 0 },
              ]}
            />
          </Demo>
          <Demo code='appearance="stats" + <Button variant="text" aria-pressed>' wide>
            <SegmentedControl
              label="Estado de la cola"
              appearance="stats"
              value={queueView === 'no-show' ? null : queueView}
              onChange={setQueueView}
              options={[
                { value: 'waiting', label: 'En espera', count: 4 },
                { value: 'care', label: 'En atención', count: 1 },
                { value: 'done', label: 'Atendidos', count: 6 },
              ]}
            />
            <p>
              Además:{' '}
              <Button
                variant="text"
                size="sm"
                aria-pressed={queueView === 'no-show'}
                iconStart={queueView === 'no-show' ? 'check' : undefined}
                onClick={() => setQueueView('no-show')}
              >
                No se presentaron (0)
              </Button>
            </p>
          </Demo>
          <Demo code='appearance="segmented"'>
            <SegmentedControl
              label="Tema"
              appearance="segmented"
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: 'Claro' },
                { value: 'system', label: 'Sistema' },
                { value: 'dark', label: 'Oscuro' },
              ]}
            />
          </Demo>
          <Demo code="<TabNav items>">
            <TabNav
              label="Filtrar consultas"
              items={[
                { href: '#navigation', label: 'Todas', current: true },
                { href: '#navigation-borradores', label: 'Borradores', current: false, count: 1 },
                { href: '#navigation-cerradas', label: 'Cerradas', current: false },
              ]}
            />
          </Demo>
          <Demo code="<Pagination>" wide>
            <Pagination page={2} totalPages={5} hrefFor={(page) => `#pagina-${page}`} />
          </Demo>
        </div>
      </Section>

      <Section id="table" title="Table" description="Escribe thead/tbody/th/td normales dentro; el envoltorio es desplazable con teclado.">
        <p className={styles.section__description}>
          <code>stackOnPhone</code>: bajo 768px cada fila es una tarjeta de «etiqueta: valor» (estrecha la ventana para verlo).
        </p>
        <Table caption="Usuarios" captionHidden stackOnPhone>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Nombre</th>
              <th scope="col" role="columnheader">Correo</th>
              <th scope="col" role="columnheader">Rol</th>
              <th scope="col" role="columnheader">Estado</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            <tr role="row">
              <td role="cell">Admin Dev</td>
              <td role="cell" data-label="Correo">admin@example.com</td>
              <td role="cell" data-label="Rol">Administración</td>
              <td role="cell" data-label="Estado">
                <Badge shape="square" tone="success" icon="check">Activo</Badge>
              </td>
            </tr>
            <tr role="row">
              <td role="cell">Médico Dev</td>
              <td role="cell" data-label="Correo">medico@example.com</td>
              <td role="cell" data-label="Rol">Médico veterinario</td>
              <td role="cell" data-label="Estado">
                <Badge shape="square">Inactivo</Badge>
              </td>
            </tr>
          </tbody>
        </Table>
        <Table caption="Cambios" density="compact">
          <thead>
            <tr>
              <th scope="col">Campo</th>
              <th scope="col">Antes</th>
              <th scope="col">Después</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Rol</td>
              <td>Administración</td>
              <td>Médico veterinario</td>
            </tr>
          </tbody>
        </Table>
      </Section>

      <Section
        id="sorting"
        title="SortableHeader / SortSheet"
        description="Orden controlado: un mismo SortValue mueve los encabezados (tableta y escritorio) y el chip «Orden» con su hoja (teléfono). Ordena en el cliente con sortRows o en el servidor con el mismo valor."
      >
        <p className={styles.section__description}>
          Aquí se ven los dos a la vez; en una pantalla real, <code>stackOnPhone</code> oculta los encabezados en el teléfono y{' '}
          <code>SortSheet phoneOnly</code> oculta el chip desde 768px.
        </p>
        <SortSheet fields={DEMO_SORT_FIELDS} value={sort} onChange={setSort} />
        <Table caption="Pacientes en espera" captionHidden stackOnPhone>
          <thead role="rowgroup">
            <tr role="row">
              {DEMO_SORT_FIELDS.map((field) => (
                <SortableHeader key={field.key} field={field} value={sort} onChange={setSort} />
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {sortedRows.map((row) => (
              <tr key={row.id} role="row">
                <td role="cell">{row.name}</td>
                <td role="cell" data-label="Especie">
                  {row.species}
                </td>
                <td role="cell" data-label="Llegada">
                  {row.arrivedAt}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Section>

      <Section id="states" title="EmptyState / LoadingState / Skeleton" description="Regiones sin contenido: vacío, sin resultados, no encontrado, sin acceso, cargando.">
        <div className={styles.grid}>
          <Demo code="<EmptyState action>">
            <EmptyState title="Nadie en espera" description="Los pacientes que registres en llegada aparecen aquí." action={<ButtonLink href={ROUTES.arrival} variant="secondary">Ir a llegada</ButtonLink>} />
          </Demo>
          <Demo code='tone="warning"'>
            <EmptyState tone="warning" title="Consulta no encontrada" description="Puede que la hayan eliminado o que el enlace esté incompleto." />
          </Demo>
          <Demo code='tone="error" appearance="plain"'>
            <EmptyState tone="error" appearance="plain" title="No se pudo cargar" action={<Button variant="secondary">Reintentar</Button>} />
          </Demo>
          <Demo code="<LoadingState rows>">
            <LoadingState label="Cargando historial…" rows={2} />
          </Demo>
          <Demo code='<Skeleton shape="title|text|circle|pill"> / <SkeletonText>'>
            <SkeletonRegion label="Cargando ejemplo…">
              <Skeleton shape="title" />
              <SkeletonText lines={3} />
              <span style={{ display: 'flex', gap: 8 }}>
                <Skeleton shape="circle" />
                <Skeleton shape="pill" />
              </span>
            </SkeletonRegion>
          </Demo>
        </div>
        <p className={styles.section__description}>
          Pantallas completas (route <code>loading.tsx</code>, primera carga de una consulta): envuelve los esqueletos en{' '}
          <code>SkeletonRegion</code>, que se anuncia una vez. Cambian de forma entre teléfono y escritorio solo con CSS.
        </p>
        <div className={styles.grid}>
          <Demo code="<PageHeaderSkeleton back actions={1}> + <ToolbarSkeleton>">
            <SkeletonRegion>
              <PageHeaderSkeleton back actions={1} />
              <ToolbarSkeleton filters={3} />
            </SkeletonRegion>
          </Demo>
          <Demo code='<ListSkeleton media="tile" separated>'>
            <SkeletonRegion>
              <ListSkeleton rows={3} media="tile" separated />
            </SkeletonRegion>
          </Demo>
          <Demo code="<TableSkeleton> (tarjetas en teléfono)">
            <SkeletonRegion>
              <TableSkeleton columns={4} rows={3} />
            </SkeletonRegion>
          </Demo>
          <Demo code='<CardSkeleton layout="tiles"> / <FormSkeleton columns>'>
            <SkeletonRegion>
              <CardSkeleton lines={4} layout="tiles" />
              <FormSkeleton fields={3} columns={3} />
            </SkeletonRegion>
          </Demo>
        </div>
      </Section>

      <Section id="dialog" title="Dialog" description="Modal nativo (foco atrapado, Escape, fondo inerte). Reemplaza window.confirm.">
        <div className={styles.row}>
          <Button variant="ghost" iconStart="trash" onClick={() => setDialog('confirm')}>
            Eliminar borrador
          </Button>
          <Button variant="secondary" onClick={() => setDialog('form')}>
            Publicar formulario
          </Button>
          <Button variant="ghost" onClick={() => setDialog('sheet')}>
            Abrir hoja inferior
          </Button>
        </div>
        <Dialog
          open={dialog === 'confirm'}
          onClose={() => setDialog(null)}
          title="¿Eliminar el borrador?"
          description="Se perderán los cambios que no hayas publicado. No se puede deshacer."
          actions={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancelar
              </Button>
              <Button onClick={() => setDialog(null)}>Eliminar borrador</Button>
            </>
          }
        />
        <Dialog
          open={dialog === 'form'}
          onClose={() => setDialog(null)}
          dismissible
          size="md"
          title="Publicar formulario"
          description="Los médicos verán la nueva versión en las próximas consultas."
          actions={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancelar
              </Button>
              <Button onClick={() => setDialog(null)}>Publicar</Button>
            </>
          }
        >
          <Field label="Nota de la versión" optional>
            <Textarea rows={3} />
          </Field>
        </Dialog>
        <Dialog
          open={dialog === 'sheet'}
          onClose={() => setDialog(null)}
          dismissible
          placement="sheet"
          title="Ordenar por"
          description='placement="sheet": hoja inferior en teléfonos (menús, selectores, «Más»); centrado desde tableta.'
        >
          <Button variant="ghost" fullWidth onClick={() => setDialog(null)}>
            Nombre, A–Z
          </Button>
          <Button variant="ghost" fullWidth onClick={() => setDialog(null)}>
            Nombre, Z–A
          </Button>
        </Dialog>
      </Section>
    </div>
  )
}
