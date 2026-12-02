'use client'

import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { ThemeProvider } from 'next-themes'

import { BrowserThemeColor } from '@/components/BrowserThemeColor'
import { getQueryClient } from '@/lib/query/query-client'

export function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient()

  return (
    // Design system: next-themes drives <html data-theme>; no attribute = follow the OS.
    <ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem>
      <BrowserThemeColor />
      <QueryClientProvider client={queryClient}>
        {children}
        {/* Renders nothing in production builds. */}
        <ReactQueryDevtools buttonPosition="top-right" />
      </QueryClientProvider>
    </ThemeProvider>
  )
}
