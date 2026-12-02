# User guide (/ayuda): keep it in sync

The in-app guide is what the clinic staff read when they don't know how something works. A guide that names a button that no longer exists, or says something is final when it can now be undone, is worse than no guide. Source: `src/i18n/es/help.ts` (text), `scripts/help-screenshots.mts` (screenshots), `src/app/(app)/ayuda/media.ts` (generated manifest).

## When the guide must change in the same PR

Any change a staff member would notice:

| Change | Update in `help.ts` |
|---|---|
| A control is renamed, added or removed (button, tab, field, menu item, badge) | Every «…» that names it, plus `marks` that point at it |
| A flow gains, loses or reorders a step | The section's `steps` |
| A rule of behavior changes: who may do something, what can be undone, what is final, what is same-day only, what is automatic | The `body` or `notes` that state the old rule. Search for the words, not just the control name: «definitivo», «irreversible», «solo puede», «no se puede» |
| A new feature or flow | A new step (or section), gated with `anyPermission` like its UI |
| A new warning or error the user can hit | A `notes` entry (`warning` if it can lose work or is irreversible, `info` otherwise) |
| A permission or role change | The `anyPermission` / `nonePermission` gates, and the role tips («Para administración») |
| A screen's layout changes visibly in a screenshot the guide uses | The screenshot (see the `update-help` skill), and its `marks` |

Not needed: server-only changes, refactors, tests, styling that doesn't change what a screenshot shows.

## Rules

1. **Same PR.** The guide is updated together with the change, never "later".
2. **Control names exactly as the app shows them**, between «comillas». `control-names.test.ts` fails when a «…» in the guide matches no text in the code: rename it in the guide, or, if it is not a control, add it to that test's allowlist with a reason.
3. **Gate by permission, never by role** (`HelpGate`), the same permission the UI checks. A tip only some roles can act on gets `anyPermission`; its general counterpart gets `nonePermission`.
4. **Plain Spanish for clinic staff:** second person (tú), short sentences, what to press and what happens. No internal names (statuses, routes, table names).
5. **Screenshots use demo data only** (`prisma/seed-demo.ts`). A screenshot that no longer matches the screen is replaced; a new image name must be generated and uploaded before `help.ts` points at it (an image missing from `media.ts` is silently skipped).
6. **The PR says what changed in the guide** (or "Sin cambios en la ayuda" with the reason) in its Summary.

## Before finishing a user-visible change

- [ ] Searched `help.ts` for every control I renamed or removed, and for words describing the old behavior
- [ ] New feature or flow has its step, gated by the same permission as its UI
- [ ] `npx vitest run "src/app/(app)/ayuda"` passes (control names, visibility, search)
- [ ] Screenshots that show the changed screen were regenerated, or the PR says why not
