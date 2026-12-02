import { FormSkeleton, PageContainer, PageHeaderSkeleton, SkeletonRegion, TableSkeleton, ToolbarSkeleton } from "@/components/ui";
import { loadingCopy } from "@/i18n/es/loading";

import styles from "./bitacora.module.scss";

/** Phones: the filter chips; tablet up: the filter form. Then the log, as cards or as a table. */
export default function Loading() {
  return (
    <PageContainer width="lg">
      <SkeletonRegion label={loadingCopy.auditLog}>
        <PageHeaderSkeleton />
        <div className={styles["phone-only"]}>
          <ToolbarSkeleton search={false} filters={2} />
        </div>
        <div className={styles["tablet-up"]}>
          <FormSkeleton fields={5} columns={3} />
        </div>
        <TableSkeleton columns={5} rows={8} />
      </SkeletonRegion>
    </PageContainer>
  );
}
