import type { Metadata, Viewport } from 'next'
import { Figtree, Fraunces } from 'next/font/google'

import { shellCopy } from '@/i18n/es/shell'
import { BROWSER_THEME_COLOR } from '@/lib/theme'

import '../styles/tokens.css'
import '../styles/arco-bridge.css'
import './globals.scss'
import { Providers } from './providers'

const figtree = Figtree({
  subsets: ['latin'],
  variable: '--font-figtree',
  display: 'swap',
})

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: shellCopy.appShortName,
    template: `%s · ${shellCopy.appShortName}`,
  },
  description: shellCopy.appDescription,
  applicationName: shellCopy.appName,
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: BROWSER_THEME_COLOR.LIGHT },
    { media: '(prefers-color-scheme: dark)', color: BROWSER_THEME_COLOR.DARK },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    // next-themes sets data-theme before hydration, hence suppressHydrationWarning.
    <html lang="es-SV" className={`${figtree.variable} ${fraunces.variable}`} suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
