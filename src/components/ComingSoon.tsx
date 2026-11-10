import Link from 'next/link'

import styles from './coming-soon.module.scss'

type ComingSoonProps = {
  title: string
  message: string
  backHref: string
  backLabel: string
}

/** Placeholder for screens that the next slices build. */
export function ComingSoon({ title, message, backHref, backLabel }: ComingSoonProps) {
  return (
    <section className={styles['coming-soon']}>
      <h1 className={styles['coming-soon__title']}>{title}</h1>
      <p className={styles['coming-soon__message']}>{message}</p>
      <Link href={backHref} className={styles['coming-soon__back']}>
        {backLabel}
      </Link>
    </section>
  )
}
