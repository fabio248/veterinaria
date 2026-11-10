import type { Metadata } from 'next'

import { arrivalPageCopy } from '@/i18n/es/pages'

import styles from './llegada.module.scss'

export const metadata: Metadata = {
  title: arrivalPageCopy.title,
}

export default function ArrivalPage() {
  return (
    <section className={styles.llegada}>
      <h1 className={styles.llegada__title}>{arrivalPageCopy.title}</h1>
      <p className={styles.llegada__placeholder}>{arrivalPageCopy.placeholder}</p>
    </section>
  )
}
