# Arco Design — Implementation Instructions
### Companion to `design-brief-historia-clinica.md`

All facts below verified against the published packages (`@arco-design/mobile-react@2.39.1`, `@arco-design/web-react@2.66.16`), July 2026.

---

## 1. Which Arco library

Arco ships **two separate React libraries**. This is the first and most consequential decision.

| | `@arco-design/mobile-react` | `@arco-design/web-react` |
|---|---|---|
| Target | Mobile H5 / WebView | Desktop, enterprise admin |
| Components | 61 | 60+ |
| Latest | 2.39.1 | 2.66.16 |
| Layout unit | `rem`, viewport-scaled | `px` |
| Token names | `--primary-color`, `--font-color` | `--primary-6`, `--color-text-1` |
| Has `Table` | **No** | Yes |
| License | MIT | MIT |

**Use `@arco-design/mobile-react` as the primary and only library**, with a responsive desktop shell (§8).

The brief establishes phones as the main data-entry device. Arco Mobile is built for finger interaction — its `Cell`, `Picker`, `ActionSheet`, `SwipeAction`, and `PullRefresh` components are the right primitives for the queue and the encounter form.

### The trap to avoid

**Do not mix the two libraries.** Their design tokens are not merely named differently — they are structured differently. Arco Mobile uses flat semantic tokens (`--primary-color`, `--font-color`, `--sub-font-color`). Arco Web uses numbered palettes (`--primary-1` through `--primary-10`, `--color-text-1` through `--color-text-4`). There is no shared theming layer between them. Theming both means maintaining two token maps by hand and watching them drift.

Desktop support is handled by scaling the mobile layout up and patching a short, specific list of touch-only components — see **§8**, which is required reading before any desktop work begins.

---

## 2. Setup

```bash
npm install @arco-design/mobile-react
```

Requires React ≥ 16.8. TypeScript definitions ship with the package.

### Viewport scaling — do this first

Arco Mobile sizes everything in `rem` relative to a root font size it computes from viewport width. Nothing renders at the right size until this is configured.

```js
import setRootPixel from '@arco-design/mobile-react/tools/flexible';

// setRootPixel(baseFontSize, designDraftWidth, maxRootPixel)
setRootPixel(50, 750, 64);
```

**Design drafts must be 750 px wide.** That is Arco Mobile's default reference width (`@base-font-size: 50`, sketch width 750 — i.e. a 375 pt phone at 2×). Any mockups produced for this project should be authored at 750 px, or every spacing value in the handoff will be wrong by a factor of two.

The third argument caps the root font size so the UI stops growing on tablets and desktop. Set it — otherwise the layout inflates absurdly on a laptop.

### Provider

```jsx
import ContextProvider from '@arco-design/mobile-react/esm/context-provider';
import es from '@arco-design/mobile-utils/esm/locale/es';

<ContextProvider locale={es} system="" useDarkMode={false}>
  <App />
</ContextProvider>
```

**A Spanish locale ships with the library.** Verified strings: `Confirmar`, `Cancelar`, `Cargando...`, `No hay más datos disponibles`, `Deslizar para actualizar`, `El campo %s es obligatorio`. This covers component-internal copy for `Form`, `Picker`, `Dialog`, `LoadMore`, `PullRefresh`, `SearchBar`, `Stepper`, `Keyboard`, `Pagination`, `Image`, `ImagePicker`, `SwipeLoad`, `DropdownMenu`, `Tag`.

The locale does **not** cover our application copy. All field labels, section headings, buttons, and validation messages specific to the clinic must be written in Spanish by us. Keep them in a single strings file so they can be reviewed by the veterinarians in one pass.

`system` accepts `'ios' | 'android' | 'pc' | ''`. Arco Mobile renders some components (notably `Dialog`) with platform-specific styling. Leave it empty to auto-detect, or pin it to one value for visual consistency across devices — **recommended for this project**, since students will use whatever phone they have and the record should look identical to everyone.

> **`system="pc"` is not a desktop mode.** It is a platform-detection flag, referenced in exactly two files in the entire library: the detection hook, and `Input`'s clear button (which swaps `onTouchEnd` for `onMouseDown`). It does not make the library responsive, does not add hover states, and does not enable mouse interaction anywhere else. See §8.

### Imports

Import per-component, not from the root, and always pair the component with its style:

```jsx
import Button from '@arco-design/mobile-react/esm/button';
import '@arco-design/mobile-react/esm/button/style';
```

This matters on a low-bandwidth clinic connection — see §6.

---

## 3. Tokens

> **Superseded:** the color values in this section are superseded by `.claude/rules/design-system.md` and `src/styles/arco-bridge.css`. Keep the rest of this section (CSS-variable layer, override mechanics) as reference.

Arco Mobile defines every token twice: as a Less variable (`@primary-color`) and as a CSS custom property (`--primary-color`). The CSS variable layer is **off by default** and gated behind a Less flag.

```less
@use-css-vars: 1;
```

**Turn it on.** It costs nothing and enables runtime theming, dark mode, and — most usefully here — the ability to override a token from a stylesheet without a rebuild.

### Base palette (verified values)

| Token | Value | Use |
|---|---|---|
| `--primary-color` | `#165DFF` | Primary actions, active states |
| `--primary-disabled-color` | `#94BFFF` | |
| `--lighter-primary-color` | `#E8F3FF` | Tinted backgrounds |
| `--success-color` | `#00B42A` | |
| `--warning-color` | `#FF7D00` | |
| `--danger-color` | `#F53F3F` | |
| `--font-color` | `#1d2129` | Primary text |
| `--sub-font-color` | `#4e5969` | Secondary text |
| `--sub-info-font-color` | `#86909c` | Tertiary / hints |
| `--disabled-color` | `#c9cdd4` | |
| `--background-color` | `#FFFFFF` | Page background |
| `--container-background-color` | `#FFFFFF` | Card / container |
| `--card-background-color` | `#F7F8FA` | Grouped sections |
| `--line-color` | `#e5e6eb` | Borders |
| `--lighter-line-color` | `#f2f3f5` | Subtle dividers |

### Clinical semantic tokens — define these

Arco's palette maps onto our triage levels almost exactly. Do not invent new colors; alias the existing ones so the whole app stays on one scale.

```less
// Triage — queue badges (brief §4.1)
@triage-verde:    @success-color;   // #00B42A — rutina
@triage-amarillo: @warning-color;   // #FF7D00 — atención
@triage-rojo:     @danger-color;    // #F53F3F — emergencia

// Vitals out-of-range flagging (brief §3.3)
@vital-normal:    @font-color;
@vital-alerta:    @warning-color;
@vital-critico:   @danger-color;

// Persistent pet-record banners (brief §4.3)
@banner-alergia:    @danger-color;
@banner-cronico:    @warning-color;
@banner-vacuna-due: @warning-color;
```

**One caution.** `--primary-color` `#165DFF` is a saturated blue and `--danger-color` `#F53F3F` is a saturated red. On a phone screen in a bright exam room, a screen full of primary-blue buttons plus red alert badges competes for attention. Reserve red strictly for clinical alerts — triage rojo, out-of-range vitals, allergy banners — and never use it for ordinary destructive UI like "delete draft." An alert that appears routinely stops being an alert.

### Overriding

Two mechanisms, use both for different purposes:

**Build-time** — `modifyVars` in the Less loader, for permanent brand changes.

**Runtime** — the `theme` prop on `ContextProvider`, which swaps CSS variables live (requires `@use-css-vars: 1`):

```jsx
<ContextProvider theme={{ 'primary-color': '#0E7C5A' }}>
```

If the clinic wants its own color rather than ByteDance blue, this is the single change that does it.

### Dark mode — available, out of scope for v1

Every token has a `@dark-*` counterpart (`@dark-background-color: #17171A`), applied via the `.arco-theme-dark` selector on `<body>`, toggled by `ContextProvider`'s `useDarkMode` / `isDarkMode` props. It is essentially free.

Leave it off for v1, but **do not hardcode a single color anywhere** — every color must come from a token. That discipline is what makes dark mode a one-line change later instead of a rewrite. It is also just good practice, and this is the cheapest possible moment to enforce it.

---

## 4. Component mapping

Screen by screen, from the brief. All components verified present in the package.

### 4.1 Cola de espera (§4.1)

| Need | Component |
|---|---|
| Screen header | `NavBar` |
| Bottom navigation | `TabBar` |
| Patient rows | `Cell` / `Cell.Group` |
| Triage badge | `Tag` (color-mapped) or `Badge` |
| Pet thumbnail | `Avatar` |
| Pull to refresh | `PullRefresh` |
| Row actions (iniciar atención) | `SwipeAction` |
| Empty state | `Result` is absent — build a small local component |
| Filter by species/status | `DropdownMenu` |

Note there is **no `Table`** in Arco Mobile. This is correct for our case — the queue is a vertical list of `Cell`s, not a grid. Do not reach for Arco Web to get a table.

### 4.2 Registro de llegada (§4.2)

| Need | Component |
|---|---|
| Owner/pet search | `SearchBar` |
| Result list | `Cell` |
| Alphabetical owner browse | `IndexBar` |
| New-owner form | `Form` + `Form.Item` + `useForm` |
| Species / sex selection | `Radio.Group` with button style |
| Reason for visit (multi) | `Checkbox.Group` |
| Confirmation | `Toast` |

### 4.3 Expediente del paciente (§4.3)

| Need | Component |
|---|---|
| Sticky pet header | `Sticky` |
| Alert banners (allergies, chronic) | `NoticeBar` — `type="warning"` / `"error"` |
| Tabs (Resumen / Consultas / Vacunas / Exámenes / Peso) | `Tabs` |
| Encounter history | `Cell` list, or `Collapse` for expandable entries |
| Vaccine timeline | `Steps` |
| Weight curve | **Not in Arco** — see §5 |
| Loading state | `Skeleton` |
| History pagination | `LoadMore` |

### 4.4 Consulta (§4.4)

The highest-traffic screen. Component choice here determines whether the form is usable one-handed.

| Need | Component |
|---|---|
| SOAP sections | `Collapse` (accordion mode, one open at a time) |
| Form scaffolding | `Form`, `Form.Item`, `useForm` |
| Numeric vitals (peso, FC, FR, temperatura) | `Input type="number"` with unit suffix, **or** `Keyboard` for a custom numeric pad |
| Enum vitals (T.LL.C., mucosas, deshidratación) | `Radio.Group` styled as chips — **not** `Picker` |
| Physical exam tri-state (Normal / Anormal / No evaluado) | `Radio.Group`, 3 options, no default selected |
| Anamnesis narrative | `Textarea` |
| Body condition score 1–9 | `Radio.Group` as chips — **not `Slider`** (touch-only, see §8) |
| Diagnosis with autocomplete | `Input` + `Popover` suggestion list |
| Product selector w/ inline create (brief §3.5) | `Popup` + `SearchBar` + `Cell` list |
| Dates (nacimiento, seguimiento) | `<DateField>` wrapper — Arco `DatePicker` on touch, native `<input type="date">` on desktop (§8) |
| Photos | `ImagePicker` / `Uploader`; `ImagePreview` for viewing |
| Save / close confirmation | `Dialog` |
| Field validation feedback | `Form.Item` built-in |
| Sticky save bar | `Sticky` |

**Two decisions worth stating explicitly:**

**Enum vitals use `Radio.Group` as chips, not `Picker`.** Arco's `Picker` is a wheel in a bottom sheet — three taps and an animation to set one value. `T.LL.C.` has four options and `Coloración de mucosas` has six. Both fit on screen as tappable chips at one tap each. The brief targets fast entry while handling an animal; a wheel picker for a four-option field is the wrong trade.

**The physical exam tri-state must not pre-select "Normal."** Arco's `Radio.Group` defaults to nothing selected, which is what we want. Eleven body systems defaulting to "Normal" would produce records asserting a full physical exam that never happened — a clinical data-integrity problem, not a UI preference.

### 4.5 Catálogo (§4.5)

`SearchBar` + `Cell.Group` grouped by `tipo`, `Popup` for the create/edit sheet, `SwipeAction` to retire a product, `Tag` for the type label.

---

## 5. What Arco does not give us

Build or source these separately:

| Gap | Approach |
|---|---|
| **Charts** (weight curve, brief §4.3) | Arco has no charting library. Use a lightweight one — the curve is a single line chart with few points. Style it from Arco tokens so it doesn't look foreign. |
| **Offline / sync** (brief §5) | Entirely ours. Arco is a component library with no data layer. |
| **Sync status indicator** | Compose from `Tag` or a small custom pill in the `NavBar`. |
| **Form autosave** | `useForm` exposes field-change subscription; wire it to local persistence. |
| **Species-aware validation** | Application logic. Arco `Form` handles rules; the reference ranges are ours. |
| **Empty / error states** | No `Result` component in mobile. Build one small shared component. |

---

## 6. Performance on a poor connection

The brief requires the app to work on unreliable clinic connectivity. Two Arco-specific measures:

**Import on demand, always.** Import from `esm/<component>` with its paired style import, never from the package root. Root imports pull all 61 components and their CSS.

**Verify the shipped bundle size before building out screens, not after.** It is far cheaper to discover a bundling misconfiguration on day three than after twenty screens depend on it.

Browser support is broad — iOS Safari 9+, Android WebView 4.4+ — which is genuinely useful for a clinic where staff bring their own, often older, phones.

---

## 7. Design resources

- **Docs:** <https://arco.design/mobile/react> — component docs at <https://arco.design/mobile/react/arco-design/pc/>
- **Figma library:** <https://www.figma.com/community/file/1143750379727993941> — official Arco Mobile components
- **Repo:** <https://github.com/arco-design/arco-design-mobile>
- **LLM docs:** Arco recommends the Context7 MCP for current component documentation — useful when generating screens with Claude, since it supplies real component APIs instead of guessed ones

**One practical caveat.** Arco Mobile is a ByteDance project and much of its issue tracker, changelog, and some deeper documentation is in Chinese. The English component docs are complete, but expect to hit Chinese-language material when debugging an edge case. Not a blocker — worth knowing before it surprises someone.

---

## 8. Desktop (PC) support

PC is a supported target for **record review, search, back-office/catalog work, and full clinical entry**. That last one is the demanding requirement: the encounter form must be completable with a mouse and keyboard.

### What we are actually dealing with

Arco Mobile is a touch-first library, and not by convention — by construction. Measured against the shipped package:

| | Count |
|---|---|
| `:hover` states in all component stylesheets | **0** |
| `@media` queries in the entire library | **2** |
| Components referencing mouse events | **1** (`Input`) |
| Components with touch handlers | **17** |
| Mouse support in `@arco-design/transformable` (gesture dep) | **none** |

There is no upstream fix coming from the gesture dependency — it is pure touch.

### Component-by-component desktop readiness

Verified by counting event handlers in each component's shipped JS.

**Work correctly with a mouse** — click/change-driven; touch handlers only add press feedback:

`Form` · `Radio` · `Checkbox` · `Textarea` · `Input` · `Collapse` · `Uploader` · `Dialog` · `Popover` · `Cell` · `Sticky` · `Popup` · `NavBar` · `SearchBar` · `Tag` · `NoticeBar` · `Steps` · `Skeleton`

This covers most of the encounter form. `Form` (28 click/change handlers), `Checkbox` (25), `Popover` (53) and `Input` (22) are all thoroughly click-driven.

**Degraded but usable** — primary action works, gesture affordance is lost:

| Component | On desktop |
|---|---|
| `Tabs` | 31 touch handlers. Swiping between panes is dead; clicking tab labels works. Acceptable. |
| `ImagePicker` | Selection via click works; some touch interactions lost. |
| `Cell` | Clickable; loses the pressed-state visual. |

**Broken with a mouse — must be addressed:**

| Component | Touch / mouse handlers | Where it hurts |
|---|---|---|
| `PickerView` | 5 / **0** | The wheel engine — `addEventListener('touchmove')`, no mouse equivalent |
| `DatePicker` | delegates to `PickerView` | `fecha_nacimiento`, `fecha_seguimiento` — **encounter form blocker** |
| `Picker` | delegates to `PickerView` | Any wheel-style selection |
| `Slider` | 4 / **0** | Body condition score 1–9 |
| `SwipeAction` | reveal is touch-only | Queue row actions (§4.1) |
| `PullRefresh` | touch-only | Queue refresh (§4.1) |
| `IndexBar` | touch-only | Alphabetical owner browse (§4.2) |

### Resolutions

The list is short and every item has a clean answer. Two of them improve mobile as well.

**1. Dates — use native `<input type="date">` on desktop.** Do not patch `PickerView`. The native control is keyboard-enterable, locale-aware, free, and better than a mouse-adapted wheel would ever be. Keep Arco's `DatePicker` on touch devices. One thin `<DateField>` wrapper switches on pointer type; every call site stays identical.

**2. Body condition score — replace `Slider` with `Radio.Group` chips.** BCS is nine discrete values, not a continuum. Chips are one tap on mobile and one click on desktop, they show all nine options at once, and they remove the only `Slider` dependency in the app. **This is a better mobile design too** — dragging a slider to a precise value while restraining an animal is the exact interaction the brief's speed-of-entry principle argues against. Adopt it on both platforms and delete the special case.

**3. Queue interactions — explicit buttons, not gestures.** `SwipeAction` and `PullRefresh` are affordances, not the only path. Every swipe action needs a visible button equivalent (which benefits mobile discoverability — students shouldn't have to *know* to swipe), and refresh needs a visible control alongside the pull gesture.

**4. Owner browse — `IndexBar` is touch-only; on desktop rely on `SearchBar`.** Search is the primary path anyway per brief §4.2. Alphabetical scrubbing is a mobile convenience; its absence on desktop costs nothing.

**5. Hover states — add a global layer.** The library ships zero. Without them a desktop UI feels dead: nothing responds to the cursor, and nothing signals what is clickable. Add one stylesheet defining hover for `Cell`, `Button`, `Tag`, and tab labels, built **from tokens** (`@lighter-primary-color` / `@card-background-color` for hover fills). Scope it behind `@media (hover: hover)` so it never triggers sticky-hover bugs on touch devices.

### Responsive shell

```
≥ 1024 px   Persistent left sidebar (queue, patients, catalog)
            Content column max-width ~720 px, not full-bleed
            Root font size capped by setRootPixel's 3rd arg
768–1023 px Single column, centered, max-width ~720 px
< 768 px    Current mobile layout, unchanged
```

The `maxRootPixel` cap in `setRootPixel(50, 750, 64)` is what stops `rem`-based sizing from inflating on a large screen. Without it a 1920 px monitor renders comically oversized UI. Set it before building desktop views, not after.

Two further desktop requirements the brief implies but Arco won't supply:

- **Keyboard navigation.** Full clinical entry by keyboard means a correct tab order through the SOAP sections and Enter-to-advance in the vitals block. Arco Mobile has no opinion on focus order; verify it explicitly.
- **Visible focus rings.** Related to the missing hover states — with no `:focus-visible` styling, keyboard users cannot see where they are. Include this in the same global stylesheet as hover.

### Scope note

This is roughly a one-stylesheet-plus-two-wrappers job, not a second front-end. But it is real work, and it is worth doing **before** twenty screens are built on the assumption that `DatePicker` works everywhere.

---

## 9. Instructions for generating screens with Claude

When prompting Claude to produce screens for this project, include:

1. **The library and version** — "`@arco-design/mobile-react` 2.39.1, mobile H5" — otherwise it will default to Arco Web or generic Tailwind
2. **The import pattern** — `esm/<component>` plus its style import
3. **Tokens only, never hex** — every color must reference a token from §3
4. **Spanish UI**, with `locale={es}` from `@arco-design/mobile-utils/esm/locale/es` for component-internal strings
5. **750 px design width**, `rem` output, `setRootPixel(50, 750, 64)` configured
6. **The relevant screen section** from `design-brief-historia-clinica.md`, and the component mapping row from §4 above

The single most useful constraint to repeat: **no hardcoded colors, no hardcoded pixel dimensions.** Tokens and `rem` only. Everything else in the brief is recoverable later; those two are the ones that quietly become unfixable across twenty screens.
