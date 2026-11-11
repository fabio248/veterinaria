# SCSS Variables

Colors come from the design system, not from Sass. Follow
`.claude/rules/design-system.md`: semantic tokens from `src/styles/tokens.css`,
written as `var(--token)` directly in the module (`var(--surface-card)`,
`var(--content-secondary)`, `var(--feedback-warning)`…). Raw colors, Sass color
variables or functions, and primitive tokens (`--crimson-700`) are never acceptable.

`src/styles/_variables.scss` holds only non-color values: radii (aliasing the
radius tokens), breakpoints, touch-target sizes, shell dimensions and z-index
layers. `src/styles/_mixins.scss` holds the responsive and interaction mixins
(`from($bp)`, `fine-pointer`, `reduced-motion`, `visually-hidden`).

## Import

A `.module.scss` that needs those values starts with:

```scss
@use '../../styles/variables' as *; // adjust relative path as needed
@use '../../styles/mixins' as *;
```

## Rules

- Colors: `var(--token)` only, per the design-system rule (and its pairing table).
- Never write `border-radius` with a raw value — use `$radius` / `$radius-sm|md|lg`
  (or `$radius-pill`).
- Breakpoints only through `@include from($bp-…)`; mobile-first, `min-width` only.
- Raw values are acceptable for spacing (`padding`, `margin`), `font-size`,
  and `font-weight` until a spacing token system exists.
