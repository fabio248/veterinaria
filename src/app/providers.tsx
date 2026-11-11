'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { useState } from 'react'

import { BrowserThemeColor } from '@/components/BrowserThemeColor'
import { ApiRequestError } from '@/lib/http/api-client'

/** Backoff for automatic GET-style retries on flaky cellular data: 1 s, then 3 s. */
const RETRY_DELAYS_MS = [1_000, 3_000]

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'online',
        retry: (failureCount, error) =>
          failureCount < RETRY_DELAYS_MS.length && error instanceof ApiRequestError && error.isTransient,
        retryDelay: (attempt) => RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)],
      },
      mutations: {
        networkMode: 'online',
        retry: false,
      },
    },
  })
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(createQueryClient)

  return (
    // Design system: next-themes drives <html data-theme>; no attribute = follow the OS.
    <ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem>
      <BrowserThemeColor />
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ThemeProvider>
  )
}
