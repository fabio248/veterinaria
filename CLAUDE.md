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

## Pull requests

Every PR with a visible change includes screenshots or a video in its description, captured with the chrome-devtools MCP and attached with `gh pr create --attach`. See `docs/pull-requests.md`.

@docs/pull-requests.md
