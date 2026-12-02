import 'server-only'

import nodemailer, { type Transporter } from 'nodemailer'
import { shellCopy } from '@/i18n/es/shell'
import { env } from '@/lib/config'
import type { EmailMessage } from './templates'

let transporter: Transporter | undefined

function gmailTransporter(user: string, appPassword: string) {
  transporter ??= nodemailer.createTransport({ service: 'gmail', auth: { user, pass: appPassword } })
  return transporter
}

/**
 * Sends one email. Throws when the provider rejects it, so callers can tell the admin.
 * Without Gmail credentials (local dev, previews) the message is written to the server log
 * instead, links included, so the flow can still be followed.
 */
export async function sendEmail(to: string, message: EmailMessage): Promise<void> {
  const config = env.emailConfig()
  if (config.transport === 'log') {
    console.info(`[email] Not sent (GMAIL_USER is unset). To: ${to}\nSubject: ${message.subject}\n\n${message.text}`)
    return
  }

  await gmailTransporter(config.user, config.appPassword).sendMail({
    from: { name: shellCopy.appName, address: config.user },
    to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  })
}
