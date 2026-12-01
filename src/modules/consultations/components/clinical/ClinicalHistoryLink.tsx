import Link from "next/link";
import { Can } from "@/components/Can/Can";
import { ROUTES } from "@/lib/routes";
import { CONSULTATION_PERMISSIONS } from "../../constants";

export type ClinicalHistoryLinkProps = {
  patientId: string;
  className?: string;
  children?: React.ReactNode;
};

/**
 * Link to a patient's clinical history, for the patients module (e.g. the
 * future patient page). Server component: it renders only for users with
 * consultations:read. Cosmetic: the history page checks the permission itself.
 *
 *   <ClinicalHistoryLink patientId={patient.id} />
 */
export function ClinicalHistoryLink({ patientId, className, children = "Historial clínico" }: ClinicalHistoryLinkProps) {
  return (
    <Can permission={CONSULTATION_PERMISSIONS.read}>
      <Link href={ROUTES.clinical.history(patientId)} className={className}>
        {children}
      </Link>
    </Can>
  );
}
