import Image from 'next/image'
import { Fragment, type ReactNode } from 'react'

import { Alert, Badge, Card } from '@/components/ui'
import { helpCopy, type HelpNote, type HelpStep } from '@/i18n/es/help'

import styles from './help.module.scss'
import { HELP_MEDIA, HELP_MEDIA_BASE } from './media'
import { highlight, stepAnchor, type HelpSectionMatch } from './search'

type Terms = readonly string[]

/** Text with the search terms marked. */
function marked(text: string, terms: Terms): ReactNode {
  return highlight(text, terms).map((part, index) =>
    part.hit ? (
      <mark key={index} className={styles['help__hit']}>
        {part.text}
      </mark>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  )
}

/** «Texto» in the copy is the name of an on-screen control: render it as a small key cap. */
function rich(text: string, terms: Terms): ReactNode {
  return text.split(/«([^»]+)»/).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className={styles['help__ui']}>
        {marked(part, terms)}
      </span>
    ) : (
      <Fragment key={index}>{marked(part, terms)}</Fragment>
    ),
  )
}

function Notes({ notes, terms }: { notes?: HelpNote[]; terms: Terms }) {
  if (!notes?.length) return null
  return (
    <div className={styles['help__notes']}>
      {notes.map((note) => (
        <Alert key={note.text} tone={note.tone} title={note.title ? rich(note.title, terms) : undefined}>
          {rich(note.text, terms)}
        </Alert>
      ))}
    </div>
  )
}

function Screenshot({ image, marks, terms }: Pick<HelpStep, 'image' | 'marks'> & { terms: Terms }) {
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
                <span>{rich(mark, terms)}</span>
              </li>
            ))}
          </ol>
        </figcaption>
      ) : null}
    </figure>
  )
}

/** One section of the guide: all of it, or the steps and notes a search found, with the terms marked. */
export function HelpSectionView({ match, terms }: { match: HelpSectionMatch; terms: Terms }) {
  const { section, steps, notes } = match
  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`} className={styles['help__section']}>
      <header className={styles['help__section-header']}>
        <div className={styles['help__section-title-row']}>
          <h2 id={`${section.id}-title`} className={styles['help__section-title']}>
            {marked(section.title, terms)}
          </h2>
          <Badge>{section.audience}</Badge>
        </div>
        <p className={styles['help__section-intro']}>{marked(section.intro, terms)}</p>
      </header>

      {steps.length > 0 ? (
        <ol className={styles['help__steps']}>
          {steps.map(({ step, number }) => (
            <li key={step.title} id={stepAnchor(section.id, number)} className={styles['help__step-item']}>
              <Card className={styles['help__step']}>
                <div className={styles['help__step-header']}>
                  <span className={styles['help__step-number']} aria-hidden="true">
                    {number}
                  </span>
                  <h3 className={styles['help__step-title']}>
                    <span className={styles['help__visually-hidden']}>{helpCopy.stepLabel(number)}: </span>
                    {rich(step.title, terms)}
                  </h3>
                </div>
                {step.body.map((paragraph) => (
                  <p key={paragraph} className={styles['help__text']}>
                    {rich(paragraph, terms)}
                  </p>
                ))}
                <Screenshot image={step.image} marks={step.marks} terms={terms} />
                <Notes notes={step.notes} terms={terms} />
              </Card>
            </li>
          ))}
        </ol>
      ) : null}

      <Notes notes={notes} terms={terms} />
    </section>
  )
}
