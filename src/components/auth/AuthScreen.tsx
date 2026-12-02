import Image from 'next/image'
import type { ReactNode } from 'react'

import { BrandMark } from '@/components/shell/BrandMark'
import { authCopy } from '@/i18n/es/auth'
import { shellCopy } from '@/i18n/es/shell'

import clinicPhoto from './clinic-photo.webp'
import styles from './auth-screen.module.scss'

export type AuthScreenProps = {
  title: string
  subtitle: ReactNode
  /** The form, plus any notice above it. */
  children: ReactNode
  /** Small print under the form. */
  note?: ReactNode
}

/** Signed-out screens (login, create a password): clinic photo and brand beside a form panel. */
export function AuthScreen({ title, subtitle, children, note }: AuthScreenProps) {
  return (
    <main className={styles['auth-screen']}>
      {/* Photo band on phones, left half from tablets up. The photo is decorative; the brand and
          tagline sit on surface-brand blocks so their contrast doesn't depend on the photo. */}
      <div className={styles['auth-screen__hero']}>
        <Image
          src={clinicPhoto}
          alt=""
          fill
          // Full width on phones, half the viewport from the tablet breakpoint ($bp-tablet).
          sizes="(min-width: 768px) 50vw, 100vw"
          preload
          placeholder="blur"
          className={styles['auth-screen__photo']}
        />
        <p className={styles['auth-screen__brand']} data-surface="brand">
          <BrandMark className={styles['auth-screen__brand-mark']} />
          {shellCopy.appShortName}
        </p>
        <div className={styles['auth-screen__caption']} data-surface="brand">
          <p className={styles['auth-screen__tagline']}>{authCopy.login.tagline}</p>
          <p className={styles['auth-screen__tagline-detail']}>{authCopy.login.taglineDetail}</p>
        </div>
      </div>

      <section aria-labelledby="auth-title" className={styles['auth-screen__panel']}>
        <div className={styles['auth-screen__content']}>
          <div className={styles['auth-screen__heading']}>
            <h1 id="auth-title" className={styles['auth-screen__title']}>
              {title}
            </h1>
            <p className={styles['auth-screen__subtitle']}>{subtitle}</p>
          </div>
          {children}
          {note && <p className={styles['auth-screen__note']}>{note}</p>}
        </div>
      </section>
    </main>
  )
}

/** Layout of the form inside an AuthScreen. */
export const authFormClassName = styles['auth-screen__form']
