import type { PatientClinicalHeader } from "../../service/patient-header.service";
import { SPECIES_LABELS } from "../../ui/format";
import styles from "./clinical.module.scss";

/** Name, species, breed and active state of the patient. No internal ids. */
export function PatientClinicalHeaderCard({ patient }: { patient: PatientClinicalHeader }) {
  const species = SPECIES_LABELS[patient.species];
  return (
    <section className={styles.patient} aria-label="Paciente">
      <div>
        <p className={styles.patientName}>{patient.name}</p>
        <p className={styles.patientMeta}>{patient.breed ? `${species} · ${patient.breed}` : species}</p>
      </div>
      <span className={styles.patientState} data-active={patient.active}>
        <span aria-hidden="true">{patient.active ? "●" : "○"}</span>
        {patient.active ? "Activo" : "Desactivado"}
      </span>
    </section>
  );
}
