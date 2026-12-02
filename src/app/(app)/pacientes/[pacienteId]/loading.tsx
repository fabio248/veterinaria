import { CardSkeleton, PageHeaderSkeleton, SkeletonRegion } from '@/components/ui'
import { loadingCopy } from '@/i18n/es/loading'

import styles from './paciente.module.scss'

/** Expediente: header with the species icon, the facts, today's visit, the owner and the latest consultation. */
export default function Loading() {
  return (
    <SkeletonRegion label={loadingCopy.patientRecord}>
      <div className={styles.paciente}>
        <PageHeaderSkeleton back media />
        <CardSkeleton header={false} lines={2} layout="tiles" />
        <CardSkeleton lines={1} layout="text" />
        <CardSkeleton lines={2} />
        <CardSkeleton lines={3} layout="text" />
      </div>
    </SkeletonRegion>
  )
}
