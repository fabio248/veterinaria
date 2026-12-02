import { SpeciesIcon } from "@/components/SpeciesIcon";
import { Badge, Card } from "@/components/ui";
import type { PatientClinicalHeader } from "../../service/patient-header.service";
import { SPECIES_LABELS } from "../../ui/format";
import styles from "./clinical.module.scss";

/** Name, species, breed and active state of the patient. No internal ids. */
export function PatientClinicalHeaderCard({ patient }: { patient: PatientClinicalHeader }) {
  const species = SPECIES_LABELS[patient.species];
  return (
    <Card as="section" padding="sm" aria-label="Paciente">
      {/* The row layout lives on an inner element: overriding the Card's own flex rules would depend on stylesheet order. */}
      <div className={styles.patient}>
        {/* Decorative: the species is written next to it. */}
        <span className={styles.patientIcon} aria-hidden="true">
          <SpeciesIcon species={patient.species} />
        </span>
        <div className={styles.patientText}>
          <p className={styles.patientName}>{patient.name}</p>
          <p className={styles.patientMeta}>{patient.breed ? `${species} · ${patient.breed}` : species}</p>
        </div>
        {patient.active ? (
          <Badge tone="success" icon="check">
            Activo
          </Badge>
        ) : (
          <Badge tone="warning" icon="warning">
            Desactivado
          </Badge>
        )}
      </div>
    </Card>
  );
}
