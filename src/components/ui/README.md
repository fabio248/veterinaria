# Shared UI components

Import from `@/components/ui`. Every variant is rendered at **`/componentes`** (dev server; in a
production build only with `ENABLE_COMPONENT_CATALOG=true`). Colors, focus and contrast rules come
from `.claude/rules/design-system.md`; these components already follow them.

Before writing a button, input, banner, badge, card, table or dialog by hand in a page, use or
extend one of these. If a screen needs a variant that doesn't exist, add it here (with a catalog
demo) rather than styling a one-off.

## Which component

| Need | Component | Notes |
|---|---|---|
| Main action of a view | `Button` (`primary`, `size="lg"` for the screen's CTA) | One primary per view or section |
| Other actions | `Button` `secondary` / `ghost` / `text` | Destructive = `ghost` + `Dialog` confirm, never red |
| Clinical alert action («Marcar emergencia») | `Button tone="alert"` | Red only for clinical alerts |
| Action that navigates | `ButtonLink` | Same props as `Button`, plus `href` |
| Toggle button | `Button aria-pressed` (secondary/ghost; `text` for a secondary filter link) | Add a check icon or label change, not color alone |
| Icon-only action | `IconButton` / `IconButtonLink` | `label` is required (aria-label); `tint` for a row's quick action («+») |
| Decorative or labelled icon | `Icon` | Decorative unless `label` is given |
| Labelled form control | `Field` + `Input` / `PasswordInput` / `Textarea` / `Select` / `SearchInput` | `Field` wires id, aria-describedby, aria-invalid |
| Number with unit (vitals) | `Input suffix="kg" suffixLabel="en kilogramos"` | Use `inputMode="decimal"`, not `type="number"`; `Field layout="row"` puts label and input on one line from desktop |
| Radios / checkboxes | `ChoiceGroup` + `Choice` (`tile`, `chip`, `plain`, `row`) | `chip` for short thumb picks, `tile` for forms, `row` for pickers in a sheet; `size="sm"` for compact rows (36px only with a mouse) |
| On/off | `Switch` (`tone="alert"` for emergency) | |
| Page or section banner | `Alert` | Pass `role` only when it appears after a user action |
| Banner that navigates («1 emergencia en espera» → Cola) | `AlertLink` | Whole banner is the link, trailing chevron |
| Form-level status that changes | `LiveAlert` | Polite status region, errors as `role="alert"` |
| One-line toned text (saved ✓) | `InlineMessage` | |
| Undo / confirmation after an action | `Toast` | Caller owns timing and placement |
| Status label | `Badge` (`pill` / `square`, tones, `solid`) | Text must say the status |
| Person's initials next to their name | `Avatar` (`sm` / `md` / `lg`) | Decorative (aria-hidden): always write the name beside it |
| Container | `Card` (+ `CardHeader`) | `recessed` for panels inside a card or page; `CardHeader size="sm"` for a small muted label («Propietario») |
| Key/value facts | `DescriptionList` (`stacked` / `inline` / `single` / `tiles`) | `tiles` for patient facts and vital signs; an item's `alert` flags a value with icon + text |
| Card-shaped section that starts collapsed (optional fields: «Examen físico», «Vacunas aplicadas») | `Disclosure` | Native `<details>`; `defaultOpen` when it already has data; content stays mounted while closed |
| Titled section without a card («Signos vitales») | `PageSection` | Small uppercase heading that names the region, optional `meta` |
| At-a-glance counts («4 En espera») | `StatGroup` inside a `Card` | Neutral numbers; an alerting count goes in an `Alert` |
| Tappable list row | `ActionRowButton` / `ActionRowLink` | `accent="alert"` for emergencies; `labelMeta` for a file number on the title line |
| Rows grouped in one card with dividers | `ActionRowList` (+ `ActionRowNumber` for a turn tile) | Each child becomes a list item |
| Row whose action is a trailing button/link | `ActionRowStatic` | Keeps the row text out of the link name |
| Form split into steps («Paso 1 de 3») | `Stepper` | Indicator only: the form keeps one `<form>`, hides the other steps' groups and moves focus to the step heading |
| Screen title | `PageHeader` (+ `BackLink`), `PageContainer` | One h1 per page |
| Switch views on the page | `SegmentedControl` (`pills` / `segmented` / `stats`) | aria-pressed buttons; `stats` for 2–4 views with a count tile each («4 En espera») |
| Filter links (URL) | `TabNav` | aria-current="page" |
| Pages of results | `Pagination` | |
| Data table | `Table` | Plain thead/tbody inside; `density="compact"` for nested |
| Sortable columns (tablet and up) | `SortableHeader` in the table's header row | Controlled `SortValue` (`{ key, direction }`) + `SortField`s; sort client-side with `sortRows` |
| Sorting on phones («Orden» chip + «Ordenar por» sheet) | `SortSheet` (`phoneOnly` next to a `stackOnPhone` table) | Same `fields` / `value` / `onChange` as the headers, so one state drives both |
| Empty, not found, no access, failed | `EmptyState` | |
| Loading a small region («Cargando historial…») | `LoadingState` | Visible message + optional rows |
| Loading a screen or a list (route `loading.tsx`, a query's first load) | `SkeletonRegion` + `PageHeaderSkeleton` / `ListSkeleton` / `TableSkeleton` / `CardSkeleton` / `FormSkeleton` / `ToolbarSkeleton` | Shaped like the content so nothing jumps; one status message, shapes `aria-hidden`; phone vs desktop in CSS only. Screen skeletons reuse the screen's own layout classes (`QueueBoardSkeleton`, `ArrivalSkeletons`, `ClinicalSkeletons`) |
| Confirmation or small form in a modal | `Dialog` | Replaces `window.confirm`; pass `returnFocusRef` (the opener) so focus comes back after closing, Safari included |
| Bottom sheet on phones (menus, pickers, «Más») | `Dialog placement="sheet"` | Docked to the bottom edge on phones, centered from tablet |
| Any other modal popup (a custom sheet, a `role="dialog"` panel) | `useFocusTrap` (`@/hooks/useFocusTrap`) | Spread `{...focusTrap}` on its root and render it only while open: focus moves in on mount, Tab wraps inside, focus returns on unmount (`returnFocusRef`). No `useEffect`. Make the page behind it `inert` |

## Normalized decisions

The app had two styling dialects. These components settle on the token-based one; migrated screens
change visibly where they used the other:

- **Heights**: 48px (`$touch-target`) for controls and buttons, 56px (`$touch-target-primary`) for a
  screen's main CTA (`size="lg"`) and list rows; `size="sm"` drops to 36px only with a mouse.
- **Borders**: 1.5px `border-input` on controls and secondary buttons; 1px `border-subtle` on cards.
- **Buttons**: weight 700; disabled = `content-disabled` on `surface-subtle`; busy = `aria-busy`.
- **Errors**: always icon + text in `feedback-error` (never `feedback-warning` for validation).
- **Optional fields** are marked «(opcional)»; required ones are not marked, except for a
  `requirement` note when a field is required only for a later step («Obligatorio para cerrar»).
- **Selected state** (toggles, tabs, chips, rows) is a fill or a brand-subtle tint plus a border,
  never color alone.

## Conventions

- One folder per component: `Name/Name.tsx` + `name.module.scss` (flat BEM, see
  `agent-os/standards/css/scss-bem.md`), exported from `index.ts`.
- Copy owned by these components lives in `src/i18n/es/ui.ts`.
- Behavior tests: `ui.ui.test.tsx` (`npm run test:ui`).
- Visual check of every route before/after a migration: `npx tsx scripts/visual-snapshots.mts --out .pr-media/visual/<name>`.
