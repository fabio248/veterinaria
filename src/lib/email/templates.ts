import { emailCopy } from '@/i18n/es/email'
import { shellCopy } from '@/i18n/es/shell'

export type EmailMessage = { subject: string; text: string; html: string }

export type PasswordLinkKind = 'invite' | 'reset'

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

/** Escapes text for HTML element content and quoted attributes. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])
}

/**
 * The invite (no password yet) or reset email, as plain text plus a minimal HTML version.
 * The HTML has no colors or styles: mail clients ignore our design tokens, and their default
 * styles stay readable in light and dark mode.
 */
export function passwordLinkEmail(kind: PasswordLinkKind, input: { name: string; url: string; expiresInHours: number }) {
  const copy = emailCopy[kind]
  const appName = shellCopy.appName
  const paragraphs = [copy.greeting(input.name), copy.intro(appName)]
  const footer = [emailCopy.expires(input.expiresInHours), emailCopy.ignore]

  const text = [...paragraphs, input.url, ...footer].join('\n\n')
  const html = [
    ...paragraphs.map((line) => `<p>${escapeHtml(line)}</p>`),
    `<p><a href="${escapeHtml(input.url)}">${escapeHtml(copy.action)}</a></p>`,
    `<p>${escapeHtml(input.url)}</p>`,
    ...footer.map((line) => `<p>${escapeHtml(line)}</p>`),
  ].join('\n')

  return { subject: copy.subject(appName), text, html } satisfies EmailMessage
}
