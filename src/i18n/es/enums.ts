import { DehydrationLevel, MucousMembraneColor, PatientSex, PatientSpecies, QueueStatus, VisitReason } from '@/generated/prisma/enums'
import { MATCH_FIELD, type MatchField } from '@/modules/arrival/constants'

export const SPECIES_LABEL = {
  [PatientSpecies.DOG]: 'Canino',
  [PatientSpecies.CAT]: 'Felino',
  [PatientSpecies.BIRD]: 'Ave',
  [PatientSpecies.RABBIT]: 'Conejo',
  [PatientSpecies.REPTILE]: 'Reptil',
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

/** Chip order = how often the clinic sees each motivo (EMERGENCY comes from the switch, not a chip). */
export const VISIT_REASON_LABEL = {
  [VisitReason.EMERGENCY]: 'Emergencia',
  [VisitReason.CONSULTATION]: 'Consulta',
  [VisitReason.VACCINATION]: 'Vacunas',
  [VisitReason.DEWORMING]: 'Antiparasitario',
  [VisitReason.PRE_SURGICAL]: 'Prequirúrgica',
  [VisitReason.FOLLOW_UP]: 'Control',
  [VisitReason.SURGERY]: 'Cirugía',
} satisfies Record<VisitReason, string>

/** Sex choices on the new-patient form («No se sabe» = UNKNOWN). */
export const SEX_OPTION_LABEL = {
  [PatientSex.MALE]: 'Macho',
  [PatientSex.FEMALE]: 'Hembra',
  [PatientSex.UNKNOWN]: 'No se sabe',
} satisfies Record<PatientSex, string>

/** Coloración de mucosas, in the order the vets pick them (most frequent first). */
export const MUCOUS_MEMBRANE_LABEL = {
  [MucousMembraneColor.PINK]: 'Rosadas',
  [MucousMembraneColor.PALE_PINK]: 'Rosadas pálidas',
  [MucousMembraneColor.PALE]: 'Pálidas',
  [MucousMembraneColor.ICTERIC]: 'Ictéricas',
  [MucousMembraneColor.CYANOTIC]: 'Cianóticas',
  [MucousMembraneColor.CONGESTED]: 'Congestivas',
} satisfies Record<MucousMembraneColor, string>

/** % de deshidratación bands. */
export const DEHYDRATION_LABEL = {
  [DehydrationLevel.UNDER_5]: '< 5 %',
  [DehydrationLevel.FROM_5_TO_6]: '5 – 6 %',
  [DehydrationLevel.FROM_7_TO_8]: '7 – 8 %',
  [DehydrationLevel.FROM_9_TO_11]: '9 – 11 %',
  [DehydrationLevel.FROM_12]: '12 % o más',
} satisfies Record<DehydrationLevel, string>
