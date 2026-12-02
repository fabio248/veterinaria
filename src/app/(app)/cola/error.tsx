'use client'

import { useQueryErrorResetBoundary } from '@tanstack/react-query'

import { Button, EmptyState, PageContainer } from '@/components/ui'
import { queueCopy as copy } from '@/i18n/es/queue'

/**
 * The queue's first snapshot failed (it streams from the server, so the board's query rejects in the
 * browser). «Reintentar» clears React Query's error state, so the board fetches again instead of
 * rethrowing the cached error, and reloads the page segment from the server.
 */
export default function QueueError({ retry }: { error: unknown; retry: () => void }) {
  const { reset } = useQueryErrorResetBoundary()

  return (
    <PageContainer>
      <EmptyState
        tone="error"
        role="alert"
        title={copy.loadFailed}
        action={
          <Button
            variant="secondary"
            onClick={() => {
              reset()
              retry()
            }}
          >
            {copy.retry}
          </Button>
        }
      />
    </PageContainer>
  )
}
