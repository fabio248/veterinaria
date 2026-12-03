import type { PatientSex, PatientSpecies } from "@/generated/prisma/enums";
import { SEX_LABEL, SPECIES_LABEL } from "@/i18n/es/enums";
import { formatAge } from "@/i18n/es/format";
import { patientReportCopy as copy } from "@/i18n/es/reports";
import { clinicToday } from "@/lib/time/clinic-date";
import { ageInMonths } from "@/modules/patients/age";
import { formatPhone } from "@/modules/people/phone";
import type { FieldItem } from "../pdf/components";
import { toFieldsView, type FieldsSource, type FieldsView } from "./fields-view";

export type PatientSource = {
  name: string;
  fileNumber: string;
  species: PatientSpecies;
  speciesOther: string | null;
  breed: string | null;
  sex: PatientSex;
  birthDate: Date | null;
  birthDateEstimated: boolean;
  owner: { firstNames: string; lastNames: string; phone: string | null };
};

/** The patient and owner blocks of a report, as the expediente screen shows them. */
export type PatientView = {
  name: string;
  fileNumber: string;
  /** «Canino · Labrador» */
  description: string;
  facts: FieldItem[];
  owner: FieldItem[];
};

const birthDateFormat = new Intl.DateTimeFormat("es-SV", { dateStyle: "long", timeZone: "UTC" });

function displayName(person: { firstNames: string; lastNames: string }): string {
  return `${person.firstNames} ${person.lastNames}`.trim();
}

/**
 * Same data as the expediente screen: species, breed, sex, age, and the owner. The phone is printed
 * in full (`7123-5512`), unlike the screen. Pure; `today` is the clinic day (YYYY-MM-DD).
 */
export function toPatientView(patient: PatientSource, today: string = clinicToday()): PatientView {
  const species = patient.speciesOther ?? SPECIES_LABEL[patient.species];
  const birthIso = patient.birthDate ? patient.birthDate.toISOString().slice(0, 10) : null;
  const birth = patient.birthDate ? birthDateFormat.format(patient.birthDate) : null;
  return {
    name: patient.name,
    fileNumber: patient.fileNumber,
    description: patient.breed ? `${species} · ${patient.breed}` : species,
    facts: [
      { label: copy.fileNumber, value: patient.fileNumber },
      { label: copy.species, value: species },
      { label: copy.breed, value: patient.breed },
      { label: copy.sex, value: patient.sex === "UNKNOWN" ? null : SEX_LABEL[patient.sex] },
      { label: copy.age, value: birthIso ? formatAge(ageInMonths(birthIso, today), patient.birthDateEstimated) : null },
      { label: copy.birthDate, value: birth && patient.birthDateEstimated ? copy.birthDateEstimated(birth) : birth },
    ],
    owner: [
      { label: copy.ownerName, value: displayName(patient.owner) },
      // In full: the printed expediente is the clinic's document (Gustavo, 2026-12-03); screens stay masked.
      { label: copy.phone, value: patient.owner.phone ? formatPhone(patient.owner.phone) : null },
    ],
  };
}

/** «Datos adicionales del paciente»: every question of the record's own form version, as the card reads them. */
export function toProfileView(fields: FieldsSource): FieldsView {
  return toFieldsView(fields, { answeredOnly: false });
}
