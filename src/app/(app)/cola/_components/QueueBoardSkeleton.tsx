import { ListSkeleton, Skeleton, SkeletonRegion } from '@/components/ui'
import { loadingCopy } from '@/i18n/es/loading'

import styles from './queue-board.module.scss'
import skeleton from './queue-board-skeleton.module.scss'

/**
 * The board while the first snapshot loads, in the board's own layout: title and date, the three
 * count tiles, the secondary views, «Llamar siguiente» (sticky above the tab bar on phones, at the
 * top of the list from tablet) and the rows.
 */
export function QueueBoardSkeleton() {
  return (
    <SkeletonRegion label={loadingCopy.queue}>
      <div className={styles['queue-board']}>
        <div aria-hidden="true" className={styles['queue-board__main']}>
          <div className={styles['queue-board__header']}>
            <Skeleton shape="title" width={180} />
            <Skeleton shape="text" width={220} />
          </div>
          <div className={styles['queue-board__views']}>
            <div className={skeleton.stats}>
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className={skeleton.stat} />
              ))}
            </div>
            <Skeleton shape="text" width={240} />
          </div>
          <div className={styles['queue-board__call']}>
            <Skeleton className={skeleton.call} />
          </div>
          <ListSkeleton rows={5} media="tile" separated />
        </div>
      </div>
    </SkeletonRegion>
  )
}
