import { PageContainer, PageHeaderSkeleton, SkeletonRegion, TableSkeleton, ToolbarSkeleton } from "@/components/ui";
import { loadingCopy } from "@/i18n/es/loading";

export default function Loading() {
  return (
    <PageContainer>
      <SkeletonRegion label={loadingCopy.users}>
        <PageHeaderSkeleton actions={1} />
        <ToolbarSkeleton filters={3} />
        <TableSkeleton columns={4} rows={5} />
      </SkeletonRegion>
    </PageContainer>
  );
}
