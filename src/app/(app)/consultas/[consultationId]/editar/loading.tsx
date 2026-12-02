import { loadingCopy } from "@/i18n/es/loading";
import { ConsultationFormSkeleton } from "@/modules/consultations/components/clinical/ClinicalSkeletons";

export default function Loading() {
  return <ConsultationFormSkeleton label={loadingCopy.consultationDraft} />;
}
