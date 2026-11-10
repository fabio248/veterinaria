import { PatientSex, PatientSpecies, QueueStatus } from '@/generated/prisma/enums'
import { MATCH_FIELD, type MatchField } from '@/modules/arrival/schema/search.schema'

export const SPECIES_LABEL = {
  [PatientSpecies.DOG]: 'Canino',
  [PatientSpecies.CAT]: 'Felino',
  [PatientSpecies.BIRD]: 'Ave',
  [PatientSpecies.RABBIT]: 'Conejo',
  [PatientSpecies.OTHER]: 'Otro',
} satisfies Record<PatientSpecies, string>

export const SEX_LABEL = {
  [PatientSex.MALE]: 'Macho',
  [PatientSex.FEMALE]: 'Hembra',
  [PatientSex.UNKNOWN]: 'Sexo no registrado',
} satisfies Record<PatientSex, string>

/** Badge on a search row when the pet already has an entry today. */
export const TODAY_ENTRY_LABEL = {
  [QueueStatus.WAITING]: 'En la cola',
  [QueueStatus.CALLED]: 'Llamado',
  [QueueStatus.IN_CONSULTATION]: 'En atención',
  [QueueStatus.DONE]: 'Atendido hoy',
  [QueueStatus.NO_SHOW]: 'No se presentó',
  [QueueStatus.CANCELLED]: 'Turno cancelado',
} satisfies Record<QueueStatus, string>

export const MATCH_FIELD_LABEL = {
  [MATCH_FIELD.FILE_NUMBER]: 'nº de expediente',
  [MATCH_FIELD.PHONE]: 'teléfono',
  [MATCH_FIELD.DUI]: 'DUI',
  [MATCH_FIELD.EMAIL]: 'correo',
  [MATCH_FIELD.PET_NAME]: 'nombre de la mascota',
  [MATCH_FIELD.OWNER_NAME]: 'propietario',
  [MATCH_FIELD.BROUGHT_BEFORE]: 'lo trajo antes',
} satisfies Record<MatchField, string>
