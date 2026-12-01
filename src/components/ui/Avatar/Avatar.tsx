import { cx } from '../cx'
import styles from './avatar.module.scss'

/** «Médico Dev» → «MD»; one word → its first two letters; empty → «?». */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const letters = words.length === 1 ? Array.from(words[0]).slice(0, 2) : [words[0], words[words.length - 1]].map((word) => Array.from(word)[0])
  return letters.join('').toLocaleUpperCase('es')
}

type AvatarProps = {
  /** The person's name: the initials are taken from it. */
  name: string
  /** `sm` 36px (table rows) · `md` 44px (list rows, default) · `lg` 56px (screen header). */
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Initials in a tinted circle, next to a person's name. Decorative: the name is always written
 * beside it, so it is hidden from assistive technology.
 */
export function Avatar({ name, size = 'md', className }: AvatarProps) {
  return (
    <span aria-hidden="true" className={cx(styles.avatar, styles[`avatar--${size}`], className)}>
      {initials(name)}
    </span>
  )
}
