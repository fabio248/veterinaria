# Pull requests: show the change working

Every PR whose change can be seen in the app includes screenshots or a short video in its description, so reviewers can judge it without checking out the branch.

## When a demo is required

| Change | Demo |
|---|---|
| New or changed screen, component, style, copy | Screenshots |
| A flow with several steps (forms, queue, consultation) | Video (or a screenshot per step) |
| Changing existing UI | Before **and** after |
| Server-only, tests, tooling, docs | None. Write "No visible change" in the Demo section |

## What to capture

- **Light and dark** themes (the design system requires checking both).
- **Mobile width** (375 px) as well as desktop, since the app is built on Arco Mobile.
- Error, empty and alert states the change touches (triage rojo, validation errors, allergy banners), not only the happy path.
- **Seed data only** (`npm run db:seed`, see `prisma/seed-demo.ts`). Never real owner or patient data: names, DUI, phone numbers or clinical notes must not appear in a PR.

## How to capture (agents)

Use the **chrome-devtools MCP** (configured in `.mcp.json`) against the dev server from `.claude/launch.json` (`http://localhost:3000`):

1. `navigate_page` to the screen; sign in with a seeded dev user.
2. `emulate` with `colorScheme` (`light` / `dark`) and, for mobile, `viewport: "375x812x2,mobile,touch"`. Each `emulate` call replaces the previous settings, so pass theme and viewport together. Omit `viewport` (or use `resize_page`) for desktop.
3. `take_screenshot` with a `filePath` for stills; `screencast_start` with a `filePath` ending in `.mp4`, then `screencast_stop`, for a video of a flow.
4. Save everything under `.pr-media/` (gitignored). Use descriptive names: `queue-dark-mobile.png`, `before-patient-form.png`.

Keep videos short (under ~30 s) and focused on the change.

## Attaching to the PR

Requires **GitHub CLI ≥ 2.99.0** (`gh --version`; upgrade with `brew upgrade gh`). Media goes up with the repeatable `--attach` flag, so nothing is committed to the repo.

Reference each file by its local path in the body; `gh` uploads it and replaces the path with the GitHub URL:

```bash
gh pr create --base develop --title "..." --body-file .pr-media/body.md \
  --attach .pr-media/queue-light-desktop.png \
  --attach .pr-media/queue-dark-mobile.png \
  --attach .pr-media/arrival-flow.mp4
```

Where `body.md` contains, in the template's Demo section:

```markdown
| Light | Dark |
|---|---|
| ![Light](.pr-media/queue-light-desktop.png) | ![Dark](.pr-media/queue-dark-mobile.png) |
```

To add media to an existing PR: `gh pr edit <number> --attach <file>`. A file not referenced in the body is appended at the end; `--attach './file.png#Alt text'` sets its alt text (otherwise the filename is used). Up to 50 files per command.

Never write "screenshot attached" without attaching it. If capturing isn't possible (no dev server, blocked flow), say so in the Demo section and why.
