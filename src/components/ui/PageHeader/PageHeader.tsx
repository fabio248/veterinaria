import Link from 'next/link'
import type { ReactNode } from 'react'

import { cx } from '../cx'
import { Icon } from '../Icon/Icon'
import styles from './page-header.module.scss'

/** «← Usuarios»: link to the parent screen. The arrow is decorative. */
export function BackLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cx(styles['back-link'], className)}>
      <Icon name="arrow-left" />
      <span>{children}</span>
    </Link>
  )
}

type PageHeaderProps = {
  title: ReactNode
  /** Muted line under the title (email, date, counts). */
  description?: ReactNode
  /** Rendered above the title. */
  back?: { href: string; label: ReactNode }
  /** Small line right above the title, in the text column (record number, category). */
  eyebrow?: ReactNode
  /** Leading visual (species icon, avatar). */
  media?: ReactNode
  /** Badges next to the title. */
  badges?: ReactNode
  /** Buttons on the right (below the title on phones). */
  actions?: ReactNode
  className?: string
}

/** The h1 of a screen with its context and main actions. One per page. */
export function PageHeader({ title, description, back, eyebrow, media, badges, actions, className }: PageHeaderProps) {
  return (
    <header className={cx(styles['page-header'], className)}>
      {back ? <BackLink href={back.href}>{back.label}</BackLink> : null}
      <div className={styles['page-header__row']}>
        {media ? <div className={styles['page-header__media']}>{media}</div> : null}
        <div className={styles['page-header__text']}>
          {eyebrow ? <div className={styles['page-header__eyebrow']}>{eyebrow}</div> : null}
          <div className={styles['page-header__title-row']}>
            <h1 className={styles['page-header__title']}>{title}</h1>
            {badges}
          </div>
          {description ? <div className={styles['page-header__description']}>{description}</div> : null}
        </div>
        {actions ? <div className={styles['page-header__actions']}>{actions}</div> : null}
      </div>
    </header>
  )
}

/** Page content column: max width, gutters and vertical rhythm between sections. */
export function PageContainer({
  children,
  width = 'md',
  className,
}: {
  children: ReactNode
  /** `sm` 640 (forms) · `md` 960 (default) · `lg` 1200 (tables). */
  width?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  return <div className={cx(styles['page-container'], styles[`page-container--${width}`], className)}>{children}</div>
}
