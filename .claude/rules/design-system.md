---
description: Color design system rules — tokens, pairings, focus ring, light/dark. Applies to any UI, styling, or component work.
---

# Design system: colors, themes and focus

Source of truth: `src/styles/tokens.css` (primitives + semantic tokens + focus ring) and `src/styles/arco-bridge.css` (points Arco Mobile's variables at our tokens). This file overrides the token values in `arco-design-implementation.md` §3; the rest of that document still applies. Audit: `docs/design-system/contrast-audit.html`. Visual reference: `docs/design-system/preview.html`.

Palette in one line: cool neutrals, **teal actions** (`action-primary`, links, the selected tint), **crimson only for the brand mark** (`content-brand` for the logo, `surface-brand` for crimson fills), red only for clinical alerts and real errors. Dark mode has three surface levels: `surface-page`, `surface-card`, `surface-raised`.

Type: headings and body both use Figtree (`--font-sans`, loaded with `next/font` in `src/app/layout.tsx`). There is no separate display face.

## Non-negotiable rules

1. **Custom styles use semantic tokens only**, as `var(--token)` in `.module.scss` / `.scss`. Never use raw hex/rgb/hsl, Sass color variables or functions (`$red`, `darken()`, `lighten()`, `rgba($c, …)`), primitive tokens (`--crimson-700`, `--gray-900`), or Arco's variables (`--primary-color`, `--font-color`…) in our code. Primitives exist only to be aliased in `tokens.css`; Arco's variables exist only to be set in `arco-bridge.css`.
2. **No per-theme styling in components.** No `[data-theme="dark"] &` overrides, no `.arco-theme-dark`, and keep Arco's `useDarkMode={false}`. Semantic tokens already flip between themes. If something looks wrong in dark mode, fix the token mapping in `tokens.css` (or the bridge), not the component.
3. **Respect the pairings below.** Text tokens are validated (WCAG AA, 4.5:1) only on the surfaces listed for them. A pairing not in the table is unverified: check the full matrix in the audit or don't use it.
4. **Never remove or restyle focus.** No `outline: none`, `outline: 0`, or custom focus colors, including on Arco components. The global `:focus-visible` rule handles every interactive element.
5. **Never convey meaning by color alone.** Status, triage, errors and selection always pair color with an icon, text or shape.
6. **Red is for clinical alerts.** `feedback-error` is reserved for triage rojo, out-of-range vitals, allergy banners and real errors. Ordinary destructive UI ("Eliminar borrador") is not an alert: see Actions.
7. **No new tokens without the process** at the bottom of this file.

## Theme switching

- `<html data-theme="light">` / `"dark"` forces a theme; no attribute = follow the OS (`prefers-color-scheme`).
- In Next.js use `next-themes` with `attribute="data-theme"`, `defaultTheme="system"`, `enableSystem`, and `suppressHydrationWarning` on `<html>`.
- `<meta name="theme-color">` (`BROWSER_THEME_COLOR` in `src/lib/theme.ts`) mirrors `surface-card` in both themes; keep it in sync.
- Arco components follow automatically through `arco-bridge.css`. Never toggle Arco's own dark mode.

## Which token to use

### Text (`content-*`)
| Token | Use for | Valid on |
|---|---|---|
| `content-primary` | Headings, body text, labels, table cells, icons that carry meaning | `surface-page`, `surface-subtle`, `surface-card`, `surface-raised`, `surface-brand-subtle` |
| `content-secondary` | Supporting text: descriptions, helper text, metadata, timestamps, placeholders | same as above |
| `content-link` | Inline text links | same as above |
| `content-disabled` | Text/icons of **disabled controls only**. Never for placeholders or helper text (exempt from contrast, so it's too faint for real content) | any surface |
| `content-on-action` | Label/icon inside a primary button | `action-primary` (+ `-hover`, `-active`) only |
| `content-on-action-secondary` | Label/icon inside a secondary button | `action-secondary` (+ `-hover`) only |
| `content-on-brand` | Text/icons on brand-colored areas (login brand tile, crimson banners) | `surface-brand` only |
| `content-on-feedback` | Text on a **solid** feedback fill (solid badges, toasts) | `feedback-success/warning/error/info` only |
| `content-brand` | The logo mark (brand icon) on neutral surfaces. A graphic, validated at 3:1: never for text, links or actions | `surface-page`, `surface-subtle`, `surface-card`, `surface-raised` |

`on-*` tokens are never interchangeable: `content-on-action` on `surface-brand` is not a valid pairing even if it looks fine in one theme.

### Backgrounds (`surface-*`)
| Token | Use for |
|---|---|
| `surface-page` | App/page background |
| `surface-subtle` | Recessed areas: section bands, table header rows, code blocks, hero bands |
| `surface-card` | Containers: cards, panels, inputs, the app header and the navigation sidebar |
| `surface-raised` | Floating UI above cards: bottom sheets, menus, popovers, dropdowns, sticky action bars. Always with `shadow-raised` (in light it is white and the shadow does the lifting; in dark it is a lighter surface) |
| `surface-brand` | Crimson fill for strong brand moments (the login brand tile, crimson banners). The container **must** have `data-surface="brand"` (inverts the focus ring) and its content uses `content-on-brand` |
| `surface-brand-subtle` | The selected tint (teal): highlighted/selected rows, pressed toggles, callouts, active nav item background |
| `surface-scrim` | Translucent backdrop behind a modal sheet or dialog. Never a text background |
| `shadow-raised` | Not a color: the `box-shadow` of floating UI (sheets, sticky actions), paired with `surface-raised`. Re-add the focus inner ring when the element is focusable (see Focus ring) |

### Borders (`border-*`)
| Token | Use for |
|---|---|
| `border-subtle` | Decorative dividers, card outlines, table row separators |
| `border-default` | Stronger decorative separation: section dividers, outlined secondary elements |
| `border-input` | The boundary of form controls (inputs, selects, textareas, checkboxes, radios, toggles). Required 3:1, so never swap it for `border-default` |

### Actions (`action-*`)
| Token | Use for |
|---|---|
| `action-primary` / `-hover` / `-active` | Teal. The main call to action. One per view/section: "Agendar cita", "Enviar", "Guardar". Also checked state of checkbox/radio/switch (`accent-color`) |
| `action-secondary` / `-hover` | Filled secondary CTA next to a primary (neutral tonal fill, so it never competes with the teal primary): "Ver carreras", "Más información". The label identifies the button, so its fill is not held to 3:1 against the surface |

Tertiary/ghost buttons: transparent background, `content-primary` or `content-link` text, `border-default` border if needed. Destructive actions (delete draft, remove a row): ghost/tertiary button with an explicit label ("Eliminar borrador") and a confirmation dialog. **Not red**: red is reserved for clinical alerts.

Arco components (`Button`, `Cell`, `Tag`, `Checkbox`…) get these colors through the bridge. Use their props (`type="primary"`, `type="ghost"`…) rather than restyling their colors.

### Feedback (`feedback-*`)
| Pattern | Tokens |
|---|---|
| Soft badge / alert (default) | background `feedback-X-subtle`, text and icon `feedback-X` |
| Solid badge / toast | background `feedback-X`, text `content-on-feedback` |
| Inline validation message | `feedback-X` text on the current surface (+ icon) |
| Invalid input | keep `border-input`, add a `feedback-error` border/icon and an error message (`aria-invalid`, `aria-describedby`) |

`success` = completed/available/normal, `warning` = needs attention, `error` = clinical alert/failed, `info` = neutral notice. Never use feedback colors for decoration or branding.

Clinical mapping (alias in Sass partials if useful, always pointing at these tokens):
| Clinical meaning | Token | Always paired with |
|---|---|---|
| Triage verde (rutina), vital normal | `feedback-success` (or `content-primary` for a normal vital) | label "Rutina" / no flag |
| Triage amarillo (atención), vital en alerta, crónico, vacuna pendiente | `feedback-warning` | icon + label |
| Triage rojo (emergencia), vital crítico, alergia | `feedback-error` | icon + label |

### Focus ring
- Global and automatic: outer ring `focus-ring-outer` (teal, never crimson or red: a red ring on an input reads as an error) + inner ring `focus-ring-inner` (page color), via `outline` + `outline-offset` + `box-shadow`.
- Inside any `surface-brand` container add `data-surface="brand"`; the ring inverts automatically.
- A component that needs its own `box-shadow` must re-add the inner ring in its `:focus-visible` state, because box-shadows don't stack:
  `box-shadow: 0 0 0 var(--focus-ring-gap) var(--focus-ring-inner), <its own shadow>;`
- Custom interactive elements (`div` with `onClick`, etc.) must be real `button`/`a` elements or have `tabindex="0"` plus keyboard handlers, so they receive the ring.

## Usage in Sass / CSS modules

```scss
.card {
  background: var(--surface-card);
  color: var(--content-primary);
  border: 1px solid var(--border-subtle);
}
.meta { color: var(--content-secondary); }
.alert { background: var(--feedback-error-subtle); color: var(--feedback-error); }
```

- Hover styles go in the global hover layer (`@media (hover: hover)`, see `arco-design-implementation.md` §8), built from tokens: `surface-brand-subtle` or `surface-subtle` for hover fills on cells/rows, and `action-*-hover` for buttons.
- Sass may hold spacing, radius and breakpoint variables, never colors.

## Adding or changing a token

1. Only when no existing semantic token describes the role. Name it by role (`surface-overlay`), never by color (`surface-red`).
2. Add it to **both** the light and dark blocks (and the `prefers-color-scheme` block) in `tokens.css`, aliasing primitives only.
3. If Arco needs it, map the matching Arco variable in `arco-bridge.css`.
4. Check contrast in both themes against every surface it will touch: text 4.5:1, UI/borders/focus 3:1. Add the pairing to the table above.
5. Update `docs/design-system/preview.html` if it's visible.

## Before finishing any UI task

- [ ] No raw colors, Sass color values/functions, primitives or Arco variables in the diff (`grep -nE "#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|darken\(|lighten\(|var\(--(crimson|teal|gray|green|amber|red|blue)-|var\(--(primary|font|sub-font|danger|warning|success|line|background)-color" <changed files>`)
- [ ] Every text/background pair is in the pairing table
- [ ] Red only on clinical alerts or real errors
- [ ] Checked in light **and** dark
- [ ] Tabbed through the UI: every interactive element shows the two-tone ring, including on brand areas
- [ ] Status/errors have an icon or text, not just color
