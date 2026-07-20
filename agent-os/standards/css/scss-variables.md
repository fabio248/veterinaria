# SCSS Variables

All SCSS must import tokens from `src/styles/_variables.scss` and use them for
colors, border-radius, and shadows. Raw hex values are never acceptable.

`src/styles/_variables.scss` does not exist yet — create it (with `$foreground`,
`$background`, `$border`, `$action`, `$error`, `$radius`, etc.) the first time a
component needs a token, then keep extending the same file rather than
inlining values or starting a second token file.

## Import

Every `.module.scss` file must start with:

```scss
@use '../../styles/variables' as *; // adjust relative path as needed
```

## Rules

- Never write a raw hex color (`#1C1C1C`, `#fff`, etc.) — always use a token.
- Never write `border-radius` with a raw value — use the shared `$radius` token.
- Raw values are acceptable for spacing (`padding`, `margin`), `font-size`,
  and `font-weight` until a spacing token system exists.
