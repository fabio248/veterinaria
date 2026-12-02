import type { Metadata } from 'next'
import Image from 'next/image'
import type { ReactNode } from 'react'

import { Alert, Badge, Card, PageContainer, PageHeader } from '@/components/ui'
import { helpCopy, helpSections, type HelpNote, type HelpStep } from '@/i18n/es/help'
import { can, requireUser } from '@/lib/auth/authorize'
import type { PermissionKey } from '@/lib/auth/types'

import styles from './help.module.scss'
import { HELP_MEDIA, HELP_MEDIA_BASE } from './media'
import { helpForReader, isForReader } from './visible'

export const metadata: Metadata = { title: helpCopy.metaTitle }

/** «Texto» in the copy is the name of an on-screen control: render it as a small key cap. */
function rich(text: string): ReactNode {
  return text.split(/«([^»]+)»/).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className={styles['help__ui']}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}

function Notes({ notes }: { notes?: HelpNote[] }) {
  if (!notes?.length) return null
  return (
    <div className={styles['help__notes']}>
      {notes.map((note) => (
        <Alert key={note.text} tone={note.tone} title={note.title}>
          {rich(note.text)}
        </Alert>
      ))}
    </div>
  )
}

function Screenshot({ image, marks }: Pick<HelpStep, 'image' | 'marks'>) {
  if (!image) return null
  const size = HELP_MEDIA[image.name]
  if (!size) return null
  const src = `${HELP_MEDIA_BASE}/${image.name}.png`
  return (
    <figure className={styles['help__figure']}>
      <a
        href={src}
        target="_blank"
        rel="noreferrer"
        aria-label={`${helpCopy.openImage}: ${image.alt}`}
        className={image.phone ? `${styles['help__shot']} ${styles['help__shot--phone']}` : styles['help__shot']}
      >
        <Image
          src={src}
          alt={image.alt}
          width={size.width}
          height={size.height}
          sizes={image.phone ? '320px' : '(min-width: 1024px) 880px, 100vw'}
          className={styles['help__image']}
        />
      </a>
      {marks?.length ? (
        <figcaption className={styles['help__legend']}>
          <p className={styles['help__legend-label']}>{helpCopy.legendLabel}</p>
          <ol className={styles['help__marks']}>
            {marks.map((mark) => (
              <li key={mark} className={styles['help__mark']}>
                <span>{rich(mark)}</span>
              </li>
            ))}
          </ol>
        </figcaption>
      ) : null}
    </figure>
  )
}

/**
 * User guide: the main flows step by step. Any signed-in user; sections, steps and tips follow
 * their permissions (see visible.ts), so each role only reads about what it can do.
 */
export default async function HelpPage() {
  const user = await requireUser()
  const has = (permission: PermissionKey) => can(user, permission)
  const sections = helpForReader(helpSections, has)
  const journey = helpCopy.summary.items.filter((item) => isForReader(item, has))

  return (
    <PageContainer>
      <PageHeader title={helpCopy.title} description={helpCopy.description} />

      {journey.length > 0 ? (
        <Card as="section" aria-labelledby="help-summary">
          <h2 id="help-summary" className={styles['help__summary-title']}>
            {helpCopy.summary.title}
          </h2>
          <ol className={styles['help__journey']}>
            {journey.map((item) => (
              <li key={item.label} className={styles['help__journey-item']}>
                <span className={styles['help__journey-label']}>{item.label}</span>
                <span className={styles['help__journey-text']}>{item.text}</span>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <nav aria-label={helpCopy.tocLabel} className={styles['help__toc']}>
        <p className={styles['help__toc-label']}>{helpCopy.tocLabel}</p>
        <ul className={styles['help__toc-list']}>
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className={styles['help__toc-link']}>
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <p className={styles['help__meta']}>{helpCopy.screenshotsNote}</p>

      {sections.map((section) => (
        <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className={styles['help__section']}>
          <header className={styles['help__section-header']}>
            <div className={styles['help__section-title-row']}>
              <h2 id={`${section.id}-title`} className={styles['help__section-title']}>
                {section.title}
              </h2>
              <Badge>{section.audience}</Badge>
            </div>
            <p className={styles['help__section-intro']}>{section.intro}</p>
          </header>

          <ol className={styles['help__steps']}>
            {section.steps.map((step, index) => (
              <li key={step.title}>
                <Card className={styles['help__step']}>
                  <div className={styles['help__step-header']}>
                    <span className={styles['help__step-number']} aria-hidden="true">
                      {index + 1}
                    </span>
                    <h3 className={styles['help__step-title']}>
                      <span className={styles['help__visually-hidden']}>{helpCopy.stepLabel(index + 1)}: </span>
                      {rich(step.title)}
                    </h3>
                  </div>
                  {step.body.map((paragraph) => (
                    <p key={paragraph} className={styles['help__text']}>
                      {rich(paragraph)}
                    </p>
                  ))}
                  <Screenshot image={step.image} marks={step.marks} />
                  <Notes notes={step.notes} />
                </Card>
              </li>
            ))}
          </ol>

          <Notes notes={section.notes} />
        </section>
      ))}
    </PageContainer>
  )
}
