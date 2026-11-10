import type { Metadata } from 'next'

import { queuePageCopy } from '@/i18n/es/pages'

import styles from './cola.module.scss'

export const metadata: Metadata = {
  title: queuePageCopy.title,
}

export default function QueuePage() {
  return (
    <section className={styles.cola}>
      <h1 className={styles.cola__title}>{queuePageCopy.title}</h1>
      <p className={styles.cola__placeholder}>{queuePageCopy.placeholder}</p>
    </section>
  )
}
