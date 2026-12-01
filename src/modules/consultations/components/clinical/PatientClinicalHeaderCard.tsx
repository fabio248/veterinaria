import { Badge, Card } from "@/components/ui";
import type { PatientClinicalHeader } from "../../service/patient-header.service";
import { SPECIES_LABELS } from "../../ui/format";
import styles from "./clinical.module.scss";

/** Name, species, breed and active state of the patient. No internal ids. */
export function PatientClinicalHeaderCard({ patient }: { patient: PatientClinicalHeader }) {
  const species = SPECIES_LABELS[patient.species];
  return (
    <Card as="section" variant="recessed" aria-label="Paciente">
      {/* The row layout lives on an inner element: overriding the Card's own flex rules would depend on stylesheet order. */}
      <div className={styles.patient}>
        <div>
          <p className={styles.patientName}>{patient.name}</p>
          <p className={styles.patientMeta}>{patient.breed ? `${species} · ${patient.breed}` : species}</p>
        </div>
        {patient.active ? (
          <Badge shape="square" tone="success" icon="check">
            Activo
          </Badge>
        ) : (
          <Badge shape="square" tone="warning" icon="warning">
            Desactivado
          </Badge>
        )}
      </div>
    </Card>
  );
}
