Adds shared UI components in `src/components/ui` so pages stop hand-styling their own buttons, inputs, banners, badges, cards, tables and dialogs: about 25 near-duplicate class sets in two styling dialects. No existing screen changes yet. This is PR 1 of a stack; the PRs above it migrate each page area with before/after screenshots. A dev-only catalog at `/componentes` renders every variant.

<details>
<summary>Claude Opus 5.5</summary>

## Summary

```text
src/components/ui/                     # import from '@/components/ui'
├── Button/        Button, ButtonLink   primary | secondary | accent | ghost | text · sm | md | lg · tone="alert" · loading · aria-pressed
├── IconButton/                          label required (aria-label) · plain | outlined | on-brand
├── Icon/                                inline SVG set, decorative by default (replaces glyphs like ⚠ ✓ ← read aloud)
├── Field/         Field, FieldError     label + hint + error; wires id / aria-describedby / aria-invalid into the control
├── Input/         Input (suffix unit), Textarea (counter), Select, PasswordInput (show/hide), SearchInput (clear)
├── Choice/        Choice, ChoiceGroup   tile | chip | plain over native radio/checkbox
├── Switch/                              card | plain · tone="alert"
├── Alert/         Alert, LiveAlert, InlineMessage, Toast
├── Badge/                               pill | square · tones · solid
├── Card/          Card, CardHeader      raised | recessed
├── DescriptionList/                     stacked | inline
├── ActionRow/     ActionRowButton, ActionRowLink   (queue rows, search results)
├── PageHeader/    PageHeader, BackLink, PageContainer
├── Tabs/          SegmentedControl (aria-pressed), TabNav (aria-current)
├── Pagination/ · Table/ · EmptyState/ (EmptyState, LoadingState, Skeleton) · Dialog/ (native <dialog>)
└── README.md                            which component for which need + the normalized decisions

src/app/(app)/componentes/              dev-only catalog (404 in production unless ENABLE_COMPONENT_CATALOG=true)
scripts/visual-snapshots.mts            builds the app on a throwaway DB, seeds a scenario, screenshots every route
```

The audit found two styling dialects (48–56px / 1.5px borders / weight 700 vs 44px / 1px / 600). The components follow the token-based one, so migrated screens will change visibly where they used the other. The README records each normalized choice (heights, borders, error icon + text, «(opcional)» marking, selected states).

`scripts/visual-snapshots.mts` gives the stacked PRs their regression evidence. It drops and reseeds its own `veterinaria_visual` database, so runs are repeatable and the dev data stays untouched. It then creates arrivals, an emergency and a draft consultation through the app and captures 24 screens × phone / desktop / desktop-dark.

## Evidence

New page, no "before". `/componentes`, every variant:

| Light | Dark |
| --- | --- |
| ![Componentes, desktop light](./desktop/catalogo.png) | ![Componentes, desktop dark](./desktop-dark/catalogo.png) |

| Phone |
| --- |
| ![Componentes, phone](./phone/catalogo.png) |

Checks:

```text
npm run typecheck   ✓
npm run lint        ✓
npm run test:ui     ✓ 266 passed   (12 new in src/components/ui/ui.ui.test.tsx: Field wiring, optional marker,
                                    unit suffix, password toggle, search clear, loading button, ChoiceGroup error,
                                    LiveAlert status vs alert)
npm test            ✓ 570 passed
```

## Merge Danger

**Door:** two-way

Only new files, plus one new `ROUTES.componentCatalog` constant and a `.gitignore` line. No existing component or page imports the new code.

**Blast Radius:** none

`/componentes` returns 404 in production builds unless `ENABLE_COMPONENT_CATALOG=true` is set.

</details>
