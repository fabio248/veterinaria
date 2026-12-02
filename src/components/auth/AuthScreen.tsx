import Image from 'next/image'
import type { ReactNode } from 'react'

import { BrandMark } from '@/components/shell/BrandMark'
import { authCopy } from '@/i18n/es/auth'
import { shellCopy } from '@/i18n/es/shell'
import type { UnsplashPhoto } from '@/lib/unsplash/login-photo'

import clinicPhoto from './clinic-photo.webp'
import styles from './auth-screen.module.scss'
import { UnsplashImage } from './UnsplashImage'

export type AuthScreenProps = {
  title: string
  subtitle: ReactNode
  /** The form, plus any notice above it. */
  children: ReactNode
  /** Small print under the form. */
  note?: ReactNode
  /** A photo hotlinked from Unsplash, credited on the caption. Without one, the bundled clinic photo. */
  photo?: UnsplashPhoto | null
}

// Full width on phones, half the viewport from the tablet breakpoint ($bp-tablet).
const PHOTO_SIZES = '(min-width: 768px) 50vw, 100vw'

/** Signed-out screens (login, create a password): a photo and the brand beside a form panel. */
export function AuthScreen({ title, subtitle, children, note, photo }: AuthScreenProps) {
  const credit = authCopy.login.photoCredit
  return (
    <main className={styles['auth-screen']}>
      {/* Photo band on phones, left half from tablets up. The photo is decorative; the brand and
          tagline sit on surface-brand blocks so their contrast doesn't depend on the photo. */}
      <div className={styles['auth-screen__hero']}>
        {photo ? (
          <UnsplashImage src={photo.src} alt="" fill sizes={PHOTO_SIZES} preload className={styles['auth-screen__photo']} />
        ) : (
          <Image
            src={clinicPhoto}
            alt=""
            fill
            sizes={PHOTO_SIZES}
            preload
            placeholder="blur"
            className={`${styles['auth-screen__photo']} ${styles['auth-screen__photo--clinic']}`}
          />
        )}
        <p className={styles['auth-screen__brand']} data-surface="brand">
          <BrandMark className={styles['auth-screen__brand-mark']} />
          {shellCopy.appShortName}
        </p>
        <div className={styles['auth-screen__caption']} data-surface="brand">
          <p className={styles['auth-screen__tagline']}>{authCopy.login.tagline}</p>
          <p className={styles['auth-screen__tagline-detail']}>{authCopy.login.taglineDetail}</p>
          {photo && (
            <p className={styles['auth-screen__credit']}>
              {credit.by} <a href={photo.photographerUrl}>{photo.photographer}</a> {credit.on}{' '}
              <a href={photo.unsplashUrl}>Unsplash</a>
            </p>
          )}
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
