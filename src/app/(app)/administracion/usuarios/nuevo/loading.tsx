import { FormSkeleton, PageContainer, PageHeaderSkeleton, SkeletonRegion } from "@/components/ui";
import { loadingCopy } from "@/i18n/es/loading";

export default function Loading() {
  return (
    <PageContainer width="sm">
      <SkeletonRegion label={loadingCopy.newUser}>
        <PageHeaderSkeleton back />
        <FormSkeleton fields={3} />
      </SkeletonRegion>
    </PageContainer>
  );
}
