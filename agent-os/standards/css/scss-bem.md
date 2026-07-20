# SCSS BEM Structure

## Block naming

Block name = kebab-case of the page or component filename.

| File                      | Block            |
| ------------------------- | ---------------- |
| `login/page.tsx`          | `.login`         |
| `cuenta/LogoutButton.tsx` | `.logout-button` |
| `registro/page.tsx`       | `.registro`      |

## Co-location

Every `.tsx` file must have a sibling `.module.scss` with the same kebab-case name.

```
login/
  page.tsx
  login.module.scss

cuenta/
  LogoutButton.tsx
  logout-button.module.scss
```

Always co-located — applies to pages and components equally.

## Flat BEM selectors

Write elements and modifiers as flat selectors, not nested `&` shortcuts.

```scss
// ✓ correct
.login { ... }
.login__input { ... }
.login__button { ... }
.login__button--primary { ... }

// ✗ wrong
.login {
  &__input { ... }
  &__button {
    &--primary { ... }
  }
}
```

Pseudo-states and `@media` queries may still be nested inside their selector:

```scss
.login__input {
  border: 1px solid $border;

  &:focus {
    border-color: $border-active;
  }
}
```
