# React: no effects in components

Source: [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect). An effect is an escape hatch for synchronizing with a system React doesn't control. Everything else has a simpler tool, with one render less and no stale intermediate state.

## Rules

1. **No `useEffect`, `useLayoutEffect` or `useInsertionEffect` in a component file.** ESLint enforces it (`no-restricted-imports` in `eslint.config.mjs`). Don't disable the rule inline.
2. **An effect is allowed only to synchronize with an external system** (browser APIs, timers, DOM outside the component's tree, subscriptions), and only **inside a named hook in a `use*.ts` file**: shared ones in `src/hooks/`, one-off ones next to their component. The hook's name and doc comment say what it synchronizes with. Check the existing hooks before writing one.
3. **Never use an effect to react to props or state** with more state. If the effect's body calls a setter, it is almost certainly one of the cases below.
4. **Hook effects have honest dependencies.** `react-hooks/exhaustive-deps` is an error. For a callback that must not re-run the effect, use `useEffectEvent`.

## What to use instead

| You want to | Do this | Example in the repo |
|---|---|---|
| Compute something from props/state | Calculate it during render (`useMemo` only if it is measurably slow) | `selected`, `head` in `QueueBoard.tsx` |
| Reset all state when an id changes | `key` on the component | `<EntryDetail key={selected.id}>` |
| Adjust some state when a prop changes | Derive it; or set state during render behind a guard | the lost selection in `QueueBoard.tsx` |
| Run something because the user did something | The event handler (several `setState` calls batch) | `closeOnLinkClick` in `ShellAccount.tsx` |
| Touch the DOM right after a handler's state update | `flushSync(() => setState(…))`, then the DOM call, in the handler | `cancelClose` in `EditConsultationForm.tsx` |
| Focus / scroll / open something when it appears | A module-level ref callback (it may return a cleanup) | `focusOnMount` (`src/lib/dom/focus-on-mount.ts`), `useFocusTrap` (`src/hooks/useFocusTrap.ts`) |
| A popup's focus: move in when it opens, trap Tab, Escape closes the innermost one, return focus | `useFocusTrap`: spread its `{ ref, onKeyDown }` on the popup and render it only while open | `Dialog`, `CloseConsultationDialog`, the queue's detail sheet |
| Tell the parent that state changed | Call the parent's callback in the same handler, or lift the state | `onDone` / `onPatientDeleted` in `EntryDetail.tsx` |
| Fetch data | A server component, or `useQuery` / `useMutation` (`.claude/rules/data-fetching.md`) | `QueueBoard.tsx` |
| Read a browser store (media query, online status, storage event) | `useSyncExternalStore` | `useMediaQuery`, `useOnlineStatus` |
| Run once per app load | Module scope, or a guard at module level | |
| Submit a form / show its pending state | Server action + `useActionState`, or `useMutation` | `LoginForm.tsx` |

## Hooks that own an effect today

| Hook | Synchronizes with |
|---|---|
| `useNow`, `useDebouncedValue`, `useElapsedFlag` | timers |
| `useEscapeKey` | a `document` keydown listener for page-level panels (skips Escapes meant for a popup) |
| `useShellChromeInert` | `inert` on the shell chrome, outside the component's tree |
| `useFocusRequest` | DOM focus that must wait for a render the handler can't flush (async validation, server data) |
| `useBrowserThemeColor` | the `<meta name="theme-color">` tags |
| `useUnsavedChangesWarning` | `beforeunload` and capture-phase click/submit guards |
| `useArrivalQueryPrefill` | `sessionStorage`, unreadable during the server render |
| `useAutosaveTimer` | a timer: autosave a moment after the last change (form builder, «Datos adicionales del paciente») |
| `useBeforeUnloadWarning` | `beforeunload` while something is unsaved |
| `useUndoShortcut` | a `window` keydown listener for Ctrl/Cmd+Z in the form builder |
| `useDraftAutosave` | the consultation draft's autosave: a timer, `visibilitychange`/`pagehide`, and capture-phase link/submit listeners that save before leaving |

## Before adding an effect

- [ ] It synchronizes with something outside React, and none of the rows above fits.
- [ ] No existing hook already does it.
- [ ] It lives in a `use*.ts` file, has a cleanup if it subscribes or starts a timer, and its dependencies are complete.
- [ ] Its body doesn't set state derived from props or other state.
