# Deployment: Vercel + Neon

The app is deployed on Vercel (Hobby plan, project `fabio248s-projects/veterinaria`), and its database is on Neon through Vercel's Neon integration (resource `neon-beige-button`).

## Environments

| Environment | Git branch | URL | Database (Neon branch) | Users |
|---|---|---|---|---|
| Production | `main` | https://veterinaria-red.vercel.app | `main` | Real accounts. The first admin is created with `npm run admin:create`, everyone else from the app |
| Testing | `develop` | https://veterinaria-git-develop-fabio248s-projects.vercel.app | `preview/develop` | `SEED_*` dev users + demo patients. Sends real emails (invites, password links) |
| PR / branch preview | any other branch | `veterinaria-git-<branch>-fabio248s-projects.vercel.app`, linked by the Vercel bot on each PR | `preview/<branch>`, copied from `dev` | `SEED_*` dev users + demo patients |

- Previews are public (Deployment Protection is off), so collaborators without a Vercel account can open them. They hold test data only. Share the dev logins privately, never in a PR.
- On GitHub, `main` is protected: changes arrive through a PR, and the `Vercel` check has to pass.
- Releasing = open a PR `develop` → `main` and merge it.

## What every build does

`vercel.json` sets the build command to:

```
prisma migrate deploy && prisma db seed && next build
```

- **Migrations** are applied to that deployment's database. A failing migration fails the build, so nothing broken gets deployed.
- **The seed** syncs permissions and roles from code in every environment. Dev users and demo data are only created where `NODE_ENV !== "production"` or `VERCEL_ENV === "preview"`, so never in production. Demo data only goes into a database with no patients. Re-running the seed never resets passwords.
- A branch created before `vercel.json` existed (before PR #19) builds with plain `next build`: no migrations, no seed, so its preview database is empty. Merge `develop` into it to fix that.

## Databases

- Each preview gets its own Neon branch, `preview/<git-branch>`, created on its first deployment and reused by later ones.
- **The Free plan allows 10 Neon branches per project**, counting `main`, `dev` and `preview/develop`, so about 7 previews can exist at a time. When the limit is hit, new previews fail with "Resource provisioning failed".
- **Cleanup is automatic:** `.github/workflows/neon-preview-cleanup.yml` deletes `preview/<branch>` when its PR is closed (merged or not). It never touches `develop`'s database. Neon also deletes a preview branch when the last Vercel deployment for that Git branch is deleted, so `vercel remove <deployment-url>` is the manual fallback.
- Preview branches are copied from the Neon project's **default** branch, which is `dev`, a branch without real data. Production is pinned to the `main` Neon branch in Neon → Integrations → Vercel settings, so changing the default never moves production.
- **Never make `main` the default again**: every new preview would start with a copy of real clinical data.
- To open Neon: `vercel integration open neon neon-beige-button`.

## Environment variables

Variables live in Vercel, not in Git. Each deployment reads them **once, at build time**.

| Variable | Production | Preview |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (+ `PG*`, `POSTGRES_*`) | set by Neon | set by Neon, one per preview branch |
| `BETTER_AUTH_SECRET` | its own value | a different value |
| `BETTER_AUTH_URL` | `https://veterinaria-red.vercel.app` | **unset**: each preview uses its own URL (`VERCEL_URL` / `VERCEL_BRANCH_URL`, see `src/lib/auth/auth.ts`) |
| `SEED_ADMIN_*`, `SEED_VET_*` | unset | dev logins (`admin@example.com`, `medico@example.com`) |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | **required** (the app fails at boot without them): the project's Gmail account and its app password | set for the **`develop` branch only**, so Testing sends real emails. Other previews have none: their invites and password links are printed in the function logs instead of sent |
| `UNSPLASH_ACCESS_KEY` | optional: the Unsplash app's Access Key, for a random photo on the login page on every visit (without it, the bundled clinic photo) | optional, same key. A new Unsplash app allows 50 API requests an hour; the login page uses about one (a batch of 30 photos cached for an hour per deployment) |

### Adding a new variable

Only Vercel project members (today: the owner) can add variables. If your PR needs one, ask them.

1. Add it to `.env.example` with a comment, so local setups know about it.
2. If the app reads it at runtime, validate it in `src/lib/config` (a missing value then fails at boot, not on first use).
3. Add it in Vercel **before the PR's preview builds**:
   ```bash
   vercel env add MY_VAR --environment preview                         # every preview
   vercel env add MY_VAR --environment preview --git-branch my-branch  # only this branch
   ```
   Values are stored as secrets by default: hidden in the dashboard and in `vercel env pull`.
4. If the preview already built without it: push a commit or click **Redeploy**. Existing deployments never pick up new values, and the same goes for changed values.
5. **Before merging to `main`**, add it to production: `vercel env add MY_VAR --environment production`.

To copy a value from your local `.env` without pasting it (here, into Testing):

```bash
printf %s "$(grep '^MY_VAR=' .env | cut -d= -f2- | tr -d '"')" | vercel env add MY_VAR --environment preview --git-branch develop
```

### Gmail

Invites and password links go out through the project's Gmail account and an app password (https://myaccount.google.com/apppasswords, 2-Step Verification on). Production and Testing share it, and Gmail allows about 500 emails a day for the account. When testing, invite an address you can read, such as `<account>+test1@gmail.com`: `@example.com` addresses bounce.

To change the app password, update `GMAIL_APP_PASSWORD` for Production and for Preview (`develop`), then redeploy both. Until then they keep the old value, and emails fail once the old password is revoked.

## First admin in production

The seed never creates users in production, and sign-up is disabled, so create the first admin once, by hand:

1. Neon → **Connect** → branch **`main`**. Copy the connection string into a gitignored `.env.production.local` as `DATABASE_URL="..."`. (Vercel marks it sensitive, so `vercel env pull` can't fetch it.)
2. Run `DOTENV_CONFIG_PATH=.env.production.local npm run admin:create` and check that the `Database:` line shows the Neon host. It asks for name, email and password, asks for confirmation, and refuses if an active user can already manage users.
3. Sign in and create the other users from the app: each one gets an email to create their own password. Then delete `.env.production.local`.

Already done for production (December 2026).

### Cleanup workflow setup (once)

1. Neon → **Settings**: copy the project ID. Then run `gh variable set NEON_PROJECT_ID` and paste it.
2. Neon → profile menu → **Settings → API keys** → create a key. Then run `gh secret set NEON_API_KEY` and paste it. The key is shown only once. If it's lost, revoke it and create a new one.

Without these the workflow fails with an error that names what is missing.

## Troubleshooting

- **Preview fails with "Resource provisioning failed":** the Neon branch limit is reached. Check Neon → Branches for `preview/...` branches whose PR is closed (the cleanup workflow may have failed: see the PR's Actions tab), and delete them.

- **Preview login fails with an origin error:** check that `BETTER_AUTH_URL` is not set for Preview.
- **No dev users on a preview:** the build ran before the `SEED_*` variables existed, or the branch has no `vercel.json`. Redeploy, or merge `develop` into the branch.
- **Build fails at `prisma migrate deploy`:** the migration fails against that database. Read the build log in Vercel (`vercel inspect --logs <deployment-url>`).
