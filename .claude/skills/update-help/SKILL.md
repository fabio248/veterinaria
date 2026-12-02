---
name: update-help
description: Update the in-app user guide (/ayuda) after a change staff would notice — a renamed, added or removed button or field, a changed rule (who can do what, what can be undone, what is final), or a new feature or flow. Covers finding the affected text in src/i18n/es/help.ts, writing new steps and notes, permission gates, the control-name test, and regenerating and uploading screenshots. Use when finishing such a change, when asked to update or review the help page, or when control-names.test.ts fails.
---

# Update the user guide (/ayuda)

Rules (when it must change, style, gates): `.claude/rules/help-guide.md`. This skill is the how.

## 1. Find what the change touches

Start from the diff, not from memory:

```bash
git diff --name-only origin/develop...HEAD
git diff origin/develop...HEAD -- 'src/i18n/es/*.ts'
```

- **Renamed or removed copy** in `src/i18n/es/*.ts` (button labels, tabs, field labels): search `help.ts` for the **old** text.
- **Changed behavior** (guards, state transitions, permissions, "same day only", undo): search `help.ts` for the words that describe the old rule, e.g.
  ```bash
  grep -n "definitivo\|irreversible\|no se puede\|solo puede\|solo quien\|no pide" src/i18n/es/help.ts
  ```
- **New feature:** find the section of the flow it belongs to (`id: 'llegada' | 'nuevo-paciente' | 'cola' | 'consulta' | 'administracion' | 'primeros-pasos'`). A new flow of its own gets a new section.

## 2. Edit `src/i18n/es/help.ts`

Shapes (`HelpSection`, `HelpStep`, `HelpNote`, `HelpGate`) are at the top of the file.

- **Step:** `title` (imperative, short), `body` (1–3 paragraphs: what to press, what happens), optional `image` + `marks` (one mark per numbered ring, in order), optional `notes`.
- **Note:** `tone: 'warning'` when the user can lose work, an action is irreversible or applies without confirmation; `'info'` otherwise. Give it a `title` when it answers a question («¿Lo registraste por error?»).
- **Control names** go between «» exactly as the UI shows them (copy them from `src/i18n/es/*.ts`). For a label with a name inside, write the fixed part and «…»: «Usar a …», «Atiende: …».
- **Gates:** the same permission the UI or route checks. Tip for supervisors → `anyPermission: ['queue:supervise']`; the general version of that tip → `nonePermission: ['queue:supervise']`.
- Update the `helpCopy.summary` items only if the patient journey itself changed.

## 3. Check

```bash
npx vitest run "src/app/(app)/ayuda"
```

- `control-names.test.ts`: every «…» in the guide must match text in the app's code. If it fails, the guide names a control that doesn't exist (fix the guide), or the «…» is not a control (add it to `NOT_CONTROLS` in the test, with the reason).
- `visible.test.ts`: permission gates. Update its expected strings if you reworded a gated tip.
- Then open `/ayuda` in the browser signed in as a role that should see the change, and as one that shouldn't. Use the guide's search box with the new control name.

## 4. Screenshots (only if a screen the guide shows changed visibly)

Screenshots are public (Vercel Blob) and contain **demo data only**. Ask the user before uploading.

1. A database with **only the demo seed** (a fresh local database, never one with real data), migrated and seeded:
   ```bash
   npx prisma migrate reset   # destroys that database's data: only on a disposable one, with the user's OK
   ```
2. Run the app (`npm run dev`), then capture. To add or change a capture, edit `scripts/help-screenshots.mts`: `shot(page, "<nn>-<name>", [{ target, n }])` draws the numbered rings that the step's `marks` explain, in the same order.
   ```bash
   npx tsx scripts/help-screenshots.mts --base http://localhost:3000 --out .pr-media/help
   ```
3. Upload under a **new version** (blobs are cached 30 days, so never overwrite one): read the current one from `HELP_MEDIA_BASE` in `src/app/(app)/ayuda/media.ts` and bump it.
   ```bash
   npx tsx scripts/help-upload.mts --dir .pr-media/help --version v2
   ```
   This rewrites `media.ts`; commit it. Point new steps at the new image names only after this, because an image missing from `media.ts` is not shown.

If screenshots can't be regenerated now, keep the old ones only when they still show the same controls, and say so in the PR.

## 5. In the PR

In the Summary, a «Ayuda» line: what changed in the guide, or "Sin cambios en la ayuda" and why. Check the template's user-guide box.
