@AGENTS.md

## Design system

All UI and styling work must follow `.claude/rules/design-system.md`.

@.claude/rules/design-system.md

## Auth and permissions

Every page, server action and route handler must follow `docs/auth.md`: check **permissions** (never role names) on the server with `requirePermission` / `requirePagePermission` / `withPermission`, and use `ROUTES` for paths.

@docs/auth.md

## Audited changes

Every create/update/deactivate goes through `src/lib/audit` inside `runAudited`; nothing is hard-deleted. See `docs/audit.md`.

@docs/audit.md
