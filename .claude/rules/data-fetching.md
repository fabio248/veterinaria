# Data fetching: TanStack Query

Sources: [TanStack Query v5 docs](https://tanstack.com/query/latest/docs/framework/react/overview) and the [Advanced Server Rendering guide](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr). Setup: `src/lib/query/`.

## Who owns what

| Data | Owner |
|---|---|
| Read-only page data that no client component reads (bitácora, user list, consultation detail) | The server component calls the service directly. Its loading UI is the route's `loading.tsx` skeleton. |
| Data a client component reads, refetches or polls (queue, arrival search, owner lookup) | `useQuery` with the module's `queryOptions`. If the page has it on the server, a streamed prefetch + `HydrateClient` (below), never `initialData` props, and no route `loading.tsx`. |
| Every write from a client component (API route **or** server action) | `useMutation`. Its success invalidates the keys it touches. |
| The public auth forms (login, set password) | Server action + `useActionState`: they must work before JS loads. |

## Rules

1. **One client, from `src/lib/query`.** Client components get it from `QueryClientProvider` (`useQueryClient`). Server components use `getRequestQueryClient()` (one per request). Never `new QueryClient()` outside `src/lib/query` and tests.
2. **Keys and options live in the module, not the component.** Each module has a client-safe `query/<module>.query.ts` with a key factory and `queryOptions`. The component, the server prefetch, the mutations' invalidation and the tests all import the same ones.
3. **The key holds every input that changes the answer** (ids, search text, filters), only serializable values, and never secrets. `@tanstack/query/exhaustive-deps` checks it.
4. **Writes invalidate, narrowly.** `onSettled: () => queryClient.invalidateQueries({ queryKey: queueKeys.all })`, not the whole cache. Use `setQueryData` only when the response is the full authoritative record for that key. If a server component shows the data too, also call `router.refresh()`.
5. **Optimistic updates only when the previous value can be restored** (`onMutate` saves it, `onError` restores it, `onSettled` invalidates). Never for clinical records, queue order or anything the server may reject for reasons the UI can't predict.
6. **Freshness per feature.** The default `staleTime` is 30 s. Live data (the queue) sets a short one and `refetchInterval`. Never `staleTime: Infinity` for data that changes (permissions, queue, records).
7. **Don't retry answers.** The default retry only repeats network, timeout and 5xx failures (`shouldRetry`). Mutations never retry: the server may already have applied the write.
8. **Four states, kept apart.**
   - Pending with no data: a **skeleton** shaped like the content (the skeletons in `@/components/ui`), never a page spinner.
   - Error with no data: `EmptyState tone="error"` with a «Reintentar» button that calls `refetch()`.
   - Success but empty: the screen's own empty state.
   - Background refetch (`isFetching` with data): keep showing the data. At most a quiet indicator.
9. **Server-prefetched data has the API's shape.** What the service returns to `prefetchFromServer` must match the JSON the route handler sends (ISO strings, not `Date`), or the first client refetch changes the type under the component.
10. **Authorization stays on the server.** A query or mutation never replaces `withPermission` / `requirePermission`.

## Patterns

### Module query file (client-safe: no Prisma, no `server-only`)

```ts
// src/modules/queue/query/queue.query.ts
import { queryOptions } from '@tanstack/react-query'
import { api } from '@/lib/http/api-client'
import { API_ROUTES } from '@/lib/routes'
import type { QueueSnapshot } from '@/modules/queue/schema/queue.schema'

export const queueKeys = {
  all: ['queue'] as const,
  today: () => [...queueKeys.all, 'today'] as const,
}

export const queueQueries = {
  today: () =>
    queryOptions({
      queryKey: queueKeys.today(),
      queryFn: ({ signal }) => api.get<QueueSnapshot>(API_ROUTES.queue, { signal }),
      staleTime: 2_000,
      refetchInterval: 5_000,
    }),
}
```

### Server prefetch + hydration

```tsx
// page.tsx (server component). No route loading.tsx next to it.
import { HydrateClient, prefetchFromServer } from '@/lib/query/server'

export default async function QueuePage() {
  await requirePagePermission('queue:manage')
  void prefetchFromServer(queueKeys.today(), () => queueService.snapshot()) // streamed, not awaited
  return (
    <HydrateClient>
      <Suspense fallback={<QueueBoardSkeleton />}>
        <QueueBoard />
      </Suspense>
    </HydrateClient>
  )
}

// QueueBoard.tsx (client): reads the hydrated cache, then polls through the API
const queue = useSuspenseQuery(queueQueries.today())
```

- **Don't await the prefetch.** The pending query streams to the client. A return visit renders at once from the data the browser already holds; awaiting would make every navigation wait for the database.
- **No route `loading.tsx` for such a page.** Next shows a route's `loading.tsx` on every navigation, even when the cache has the data. The skeleton is the reading component's Suspense fallback, so only a first visit (empty cache) sees it.
- **Add an `error.tsx`** (`cola/error.tsx`): a failed load rejects the query in the browser. Its «Reintentar» calls `useQueryErrorResetBoundary().reset()` and then `retry()`.

### Mutation (API route or server action)

```tsx
const queryClient = useQueryClient()
const callNext = useMutation({
  mutationFn: (expectedEntryId: string) => api.post<QueueActionResult>(API_ROUTES.queueCallNext, { expectedEntryId }),
  onSettled: () => queryClient.invalidateQueries({ queryKey: queueKeys.all }),
})
```

A server action is **wrapped**, never passed as `mutationFn` itself: React Query calls `mutationFn(variables, context)`, and a server action would send the context (it holds the QueryClient) to the server as a second argument.

```ts
mutationFn: (input: unknown) => closeConsultationAction(input) // not: mutationFn: closeConsultationAction
```

Actions that return `{ ok: false, … }` for domain failures (the consultation actions) keep doing so: the form branches on the result, and only a thrown error (no response) rejects `mutateAsync`.

## Tests

`renderWithQueryClient` / `createTestQueryClient` (`src/test/query-client.tsx`): a fresh client per test, no retries. Seed the cache with `client.setQueryData(queueKeys.today(), …)` instead of mocking the hook.

## Devtools

`ReactQueryDevtools` is mounted in `src/app/providers.tsx` and renders nothing in production builds.

## Before finishing

- [ ] No inline `queryKey: ['…']` in components: keys come from the module's factory
- [ ] Every mutation invalidates (or sets) the keys it changes, and `router.refresh()`es server-rendered data it changes
- [ ] Pending shows a skeleton, error shows a retry, refetch keeps the content
- [ ] `npm run lint` passes (TanStack Query plugin)
