@AGENTS.md

## Design system

All UI and styling work must follow `.claude/rules/design-system.md`.

@.claude/rules/design-system.md

## React effects

No `useEffect` in components: derive during render, use event handlers, `key`, ref callbacks, `useSyncExternalStore` or React Query. An effect that syncs with an external system lives in a named hook (`use*.ts`). ESLint enforces it.

@.claude/rules/react-effects.md

## Data fetching

Client reads go through `useQuery` with the module's key factory and `queryOptions`; every client write goes through `useMutation` and invalidates the keys it touches. Server components prefetch with `prefetchFromServer` + `HydrateClient` instead of passing `initialData`. Pending states show skeletons, not spinners.

@.claude/rules/data-fetching.md

## User guide (/ayuda)

Every change a staff member would notice (a renamed or new control, a changed rule, a new feature) updates the in-app guide in the same PR. See `.claude/rules/help-guide.md`; the `update-help` skill has the steps.

@.claude/rules/help-guide.md

## Auth and permissions

Every page, server action and route handler must follow `docs/auth.md`: check **permissions** (never role names) on the server with `requirePermission` / `requirePagePermission` / `withPermission`, and use `ROUTES` for paths.

@docs/auth.md

## Audited changes

Every create/update/deactivate goes through `src/lib/audit` inside `runAudited`; nothing is hard-deleted. See `docs/audit.md`.

@docs/audit.md

## Pull requests

Every PR with a visible change includes screenshots or a video in its description, captured with the chrome-devtools MCP and attached with `gh pr create --attach`. See `docs/pull-requests.md`.

@docs/pull-requests.md

## Deployment and environment variables

Vercel + Neon, see `docs/deployment.md`. A change that needs a new environment variable adds it to `.env.example` and to the validation in `src/lib/config`, and its PR description tells the Vercel owner to add it for Preview (and for Production before releasing): variables live in Vercel, not in Git.
