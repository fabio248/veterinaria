import { CardSkeleton, FormSkeleton, PageContainer, PageHeaderSkeleton, SkeletonRegion } from "@/components/ui";
import { loadingCopy } from "@/i18n/es/loading";

import styles from "../users.module.scss";

/** The user's data form, with «Contraseña» and «Estado» beside it on desktop (below it on phones). */
export default function Loading() {
  return (
    <PageContainer>
      <SkeletonRegion label={loadingCopy.user}>
        <PageHeaderSkeleton back media />
        <div className={styles["edit-layout"]}>
          <FormSkeleton fields={3} />
          <div className={styles["edit-layout__side"]}>
            <CardSkeleton lines={2} layout="text" />
            <CardSkeleton lines={2} layout="text" />
          </div>
        </div>
      </SkeletonRegion>
    </PageContainer>
  );
}
