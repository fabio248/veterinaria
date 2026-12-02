/** The queue's error screen: a failed first snapshot can be retried without leaving the page. */
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { queueCopy } from '@/i18n/es/queue'
import { renderWithQueryClient } from '@/test/query-client'

import QueueError from './error'

describe('QueueError', () => {
  it('announces the failure and retries the page', async () => {
    const retry = vi.fn()
    renderWithQueryClient(<QueueError error={new Error('snapshot failed')} retry={retry} />)

    expect(screen.getByRole('alert')).toHaveTextContent(queueCopy.loadFailed)
    await userEvent.click(screen.getByRole('button', { name: queueCopy.retry }))

    expect(retry).toHaveBeenCalledTimes(1)
  })
})
