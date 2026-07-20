# Next.js & TypeScript Standards

**Stack:** Next.js 16 · React 19 · TypeScript 5 · Prisma 7 · Zod 4  
**Source:** Vercel React Best Practices v1.0.0

Agents and contributors must follow these rules when writing, reviewing, or refactoring code in this repo.

---

## 1. Eliminating Waterfalls — CRITICAL

### 1.1 Defer await until actually needed

Move `await` into the branch that uses the data, not before the branch.

```typescript
// ❌ blocks both paths
const data = await fetchData()
if (earlyReturn) return null
use(data)

// ✅ only fetches when needed
if (earlyReturn) return null
const data = await fetchData()
use(data)
```

### 1.2 Parallelize independent fetches with Promise.all

```typescript
// ❌ sequential — slow
const user = await getUser(id)
const settings = await getSettings(id)

// ✅ parallel
const [user, settings] = await Promise.all([getUser(id), getSettings(id)])
```

### 1.3 Start promises early in API routes; await late

```typescript
// ✅ kick off all promises at top, await at point of use
export async function GET(req: Request) {
  const userP = getUser(req)
  const configP = getConfig()
  const [user, config] = await Promise.all([userP, configP])
  return Response.json({ user, config })
}
```

### 1.4 Use Suspense to stream independent server components

Wrap independently-fetching subtrees in `<Suspense>` so each streams as soon as it resolves instead of blocking the full page.

```tsx
// ✅
<Suspense fallback={<Skeleton />}>
  <ProductList />
</Suspense>
<Suspense fallback={<Skeleton />}>
  <Recommendations />
</Suspense>
```

---

## 2. Bundle Size — CRITICAL

### 2.1 Import directly, never from barrel files

```typescript
// ❌ pulls entire library into bundle
import { Button } from '@/components'

// ✅ direct import
import { Button } from '@/components/ui/Button'
```

### 2.2 Lazy-load heavy client components with next/dynamic

```typescript
import dynamic from 'next/dynamic'

const Chart = dynamic(() => import('@/components/Chart'), { ssr: false })
```

### 2.3 Load analytics / logging after hydration

```typescript
// ✅ non-blocking third-party init
useEffect(() => {
  import('@/lib/analytics').then(({ init }) => init())
}, [])
```

### 2.4 Preload on hover/focus for perceived speed

```tsx
<Link href="/product/123" onMouseEnter={() => router.prefetch('/product/123')}>
  View product
</Link>
```

---

## 3. Server-Side Performance — HIGH

### 3.1 Always authenticate Server Actions like API routes

```typescript
'use server'
export async function updateProduct(id: string, data: unknown) {
  const session = await auth()
  if (!session) throw new Error('Unauthorized')
  // ...
}
```

### 3.2 Deduplicate per-request DB calls with React.cache()

```typescript
import { cache } from 'react'
import { db } from '@/lib/db'

export const getProduct = cache(async (id: string) => {
  return db.product.findUnique({ where: { id } })
})
```

Multiple server components calling `getProduct(id)` within the same request will share one DB query.

### 3.3 Parallelize fetches via component composition

Split a component that fetches A then B into two sibling components that each fetch independently — React renders them in parallel.

```tsx
// ✅ renders in parallel, no waterfall
export default function Page() {
  return (
    <>
      <ProductDetails id={id} />
      <RelatedProducts id={id} />
    </>
  )
}
```

### 3.4 Minimize data serialized across RSC boundaries

Only pass the fields the client component actually needs. Never pass full DB rows to client components.

```typescript
// ❌ serializes entire Prisma model
<ClientCard product={product} />

// ✅ pass only what's needed
<ClientCard name={product.name} price={product.price} />
```

### 3.5 Use after() for non-blocking post-response work

```typescript
import { after } from 'next/server'

export async function POST(req: Request) {
  const result = await processOrder(req)
  after(async () => sendConfirmationEmail(result.orderId))
  return Response.json(result)
}
```

---

## 4. Re-render Optimization — MEDIUM

### 4.1 Derive state during render, not in effects

```typescript
// ❌ extra render cycle
const [isAdmin, setIsAdmin] = useState(false)
useEffect(() => {
  setIsAdmin(user.role === 'admin')
}, [user.role])

// ✅ computed inline
const isAdmin = user.role === 'admin'
```

### 4.2 Use functional setState for stable callbacks

```typescript
// ❌ captures stale count
const increment = useCallback(() => setCount(count + 1), [count])

// ✅ always reads latest value
const increment = useCallback(() => setCount((c) => c + 1), [])
```

### 4.3 Use primitive values as effect dependencies

```typescript
// ❌ new object reference every render triggers effect
useEffect(() => { ... }, [user])

// ✅ stable primitive
useEffect(() => { ... }, [user.id])
```

### 4.4 Lazy-initialize expensive useState values

```typescript
// ❌ runs on every render
const [state, setState] = useState(expensiveInit())

// ✅ runs once
const [state, setState] = useState(() => expensiveInit())
```

### 4.5 Use startTransition for non-urgent updates

```typescript
import { useTransition } from 'react'

const [isPending, startTransition] = useTransition()
startTransition(() => setFilter(newFilter))
```

### 4.6 Use refs for high-frequency transient values

Store values that change frequently but don't need to trigger renders (e.g., scroll position, mouse coordinates) in `useRef`, not `useState`.

---

## 5. Rendering Performance — MEDIUM

### 5.1 Use explicit ternary, not && for conditional rendering

```tsx
// ❌ renders "0" when count is 0
{
  count && <Badge>{count}</Badge>
}

// ✅ always renders the right thing
{
  count > 0 ? <Badge>{count}</Badge> : null
}
```

### 5.2 Hoist static JSX outside components

```tsx
// ❌ new object every render
function Page() {
  const icon = <Icon name="star" />
  return <Button icon={icon} />
}

// ✅ created once
const ICON = <Icon name="star" />
function Page() {
  return <Button icon={ICON} />
}
```

### 5.3 Apply content-visibility to long lists

```css
.product-card {
  content-visibility: auto;
  contain-intrinsic-size: 0 200px;
}
```

### 5.4 Prefer useTransition over manual loading boolean

```typescript
// ✅
const [isPending, startTransition] = useTransition()
// use isPending instead of a manual isLoading state
```

---

## 6. JavaScript Performance — LOW-MEDIUM

### 6.1 Use Set/Map for O(1) lookups

```typescript
// ❌ O(n) each call
const hasProduct = ids.includes(id)

// ✅ O(1)
const idSet = new Set(ids)
const hasProduct = idSet.has(id)
```

### 6.2 Build index maps for repeated lookups

```typescript
const productMap = new Map(products.map((p) => [p.id, p]))
const product = productMap.get(id) // O(1) repeatedly
```

### 6.3 Combine multiple array iterations into one

```typescript
// ❌ two passes
const active = products.filter((p) => p.active)
const names = active.map((p) => p.name)

// ✅ one pass
const names = products.reduce<string[]>((acc, p) => {
  if (p.active) acc.push(p.name)
  return acc
}, [])
```

### 6.4 Hoist RegExp outside loops

```typescript
// ✅ compiled once
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
function isEmail(s: string) {
  return EMAIL_RE.test(s)
}
```

### 6.5 Early return from functions

```typescript
function process(item: Item | null) {
  if (!item) return
  // happy path continues
}
```

---

## 7. TypeScript Conventions

### 7.1 Validate external data at boundaries with Zod

All user input, API responses, and env vars must be validated with Zod before use.

```typescript
import { z } from 'zod'

const ProductSchema = z.object({
  name: z.string().min(1),
  price: z.number().positive(),
})

type Product = z.infer<typeof ProductSchema>
```

### 7.2 Prefer `type` over `interface` for object shapes

Use `interface` only when declaration merging is intentional.

### 7.3 Never use `any`; use `unknown` and narrow

```typescript
// ❌
function parse(data: any) {
  return data.id
}

// ✅
function parse(data: unknown) {
  const parsed = ProductSchema.parse(data)
  return parsed.id
}
```

### 7.4 Use `satisfies` to preserve literal types while checking shape

```typescript
const config = {
  theme: 'dark',
  locale: 'en',
} satisfies AppConfig
```

### 7.5 Strict mode is required — never disable it

`"strict": true` is set in `tsconfig.json` and must not be removed or overridden.

---

## 8. File & Directory Conventions

```
src/
  app/           # Next.js App Router: layouts, pages, loading, error
  components/    # Shared React components (no barrel index.ts)
  lib/           # Pure utilities, DB client, server-only helpers
  hooks/         # Custom React hooks (use*.ts)
  actions/       # Server Actions ('use server' files)
  types/         # Shared TypeScript types and Zod schemas
```

- Server-only code (DB, secrets) lives in `lib/` — never imported by client components directly.
- Mark files that must never reach the client with `import 'server-only'`.
- Use path alias `@/` for all internal imports.
