import type { Metadata } from 'next'

import { signInCopy as copy } from '@/i18n/es/auth'

import styles from './ingresar.module.scss'

export const metadata: Metadata = {
  title: copy.title,
}

/** Placeholder until the auth module provides the real login. Shows no data. */
export default function SignInPage() {
  return (
    <main className={styles.ingresar}>
      <h1 className={styles['ingresar__title']}>{copy.title}</h1>
      <p className={styles['ingresar__message']}>{copy.message}</p>
    </main>
  )
}
