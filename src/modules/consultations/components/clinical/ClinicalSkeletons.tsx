import {
  CardSkeleton,
  FormSkeleton,
  ListSkeleton,
  PageHeaderSkeleton,
  Skeleton,
  SkeletonRegion,
  ToolbarSkeleton,
} from "@/components/ui";
import { loadingCopy } from "@/i18n/es/loading";

import styles from "./clinical.module.scss";

/**
 * Route loading skeletons of the clinical screens, in the screens' own column (`clinical.page`):
 * back link, the patient's header card, then the screen's body.
 */
function ClinicalSkeleton({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <SkeletonRegion label={label}>
        <Skeleton shape="text" width={180} />
        <ListSkeleton rows={1} media="tile" />
        {children}
      </SkeletonRegion>
    </main>
  );
}

/** A consultation: title with status and actions, then its SOAP sections. */
export function ConsultationDetailSkeleton() {
  return (
    <ClinicalSkeleton label={loadingCopy.consultation}>
      <PageHeaderSkeleton actions={1} />
      <CardSkeleton lines={4} layout="tiles" />
      <CardSkeleton lines={3} layout="text" />
      <CardSkeleton lines={3} layout="text" />
    </ClinicalSkeleton>
  );
}

/** The consultation form (new or editing a draft): its first sections of fields. */
export function ConsultationFormSkeleton({ label }: { label: string }) {
  return (
    <ClinicalSkeleton label={label}>
      <PageHeaderSkeleton description={false} />
      <FormSkeleton fields={3} submit={false} />
      <FormSkeleton fields={4} columns={2} />
    </ClinicalSkeleton>
  );
}

/** A patient's history: title and «Nueva consulta», the status filters and the consultations. */
export function PatientHistorySkeleton() {
  return (
    <ClinicalSkeleton label={loadingCopy.history}>
      <PageHeaderSkeleton actions={1} />
      <ToolbarSkeleton search={false} filters={3} />
      <ListSkeleton rows={4} media="none" separated />
    </ClinicalSkeleton>
  );
}
