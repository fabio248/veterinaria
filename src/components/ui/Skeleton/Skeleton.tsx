import type { CSSProperties, ReactNode } from 'react'

import { uiCopy } from '@/i18n/es/ui'

import { cx } from '../cx'
import styles from './skeleton.module.scss'

type Size = number | string

type SkeletonProps = {
  /** `rect` (default) block · `text` one line of body text · `title` a heading line · `circle` avatar/icon · `pill` badge, chip or button. */
  shape?: 'rect' | 'text' | 'title' | 'circle' | 'pill'
  width?: Size
  height?: Size
  className?: string
}

/**
 * Placeholder for content that is loading. Decorative (aria-hidden): put skeletons inside a
 * `SkeletonRegion`, which announces the loading state once.
 */
export function Skeleton({ shape = 'rect', width, height, className }: SkeletonProps) {
  const style: CSSProperties = {}
  if (width !== undefined) style.width = width
  if (height !== undefined) style.height = height
  if (shape === 'circle' && width !== undefined && height === undefined) style.height = width
  return <span aria-hidden="true" className={cx(styles.skeleton, styles[`skeleton--${shape}`], className)} style={style} />
}

/** A paragraph: `lines` text lines, the last one shorter. */
export function SkeletonText({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cx(styles['skeleton-text'], className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} shape="text" width={index === lines - 1 && lines > 1 ? '60%' : '100%'} />
      ))}
    </span>
  )
}

/**
 * The loading region: `aria-busy`, one polite status message for screen readers (visually hidden
 * unless `showLabel`), and the skeletons. Every skeleton screen is wrapped in one.
 */
export function SkeletonRegion({
  label = uiCopy.loading,
  showLabel = false,
  children,
  className,
}: {
  label?: ReactNode
  showLabel?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div aria-busy="true" className={cx(styles['skeleton-region'], className)}>
      <p role="status" className={cx(styles['skeleton-region__label'], !showLabel && styles['skeleton-region__label--hidden'])}>
        {label}
      </p>
      {children}
    </div>
  )
}
