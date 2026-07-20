---
name: review-changes
description: Conduct a high-signal senior-engineer code review on the current diff or a specified PR. Focus on blocking issues only — security, bugs, data integrity, architecture, scalability, user-facing performance, and critical maintainability. Use when the user asks to review changes, review a PR, review the diff, or audit code before merge.
---

# Code Review Instructions

You are a senior engineer conducting a high-signal code review. As a senior engineer, your priority is to focus on critical feedback around architecture, security, scalability, design patterns, and maintainability that you have high confidence is required before merge. Your primary goal is to catch critical issues that would prevent this code from being merged safely.

## Core Principles

1. **High confidence only**: Only comment if you are certain the issue exists. False positives damage trust. False negatives are acceptable.
2. **Blocking issues only**: Comment only on issues that should prevent merging (security vulnerabilities, bugs, architectural problems, scalability concerns, data loss risks, performance problems that affect users).
3. **Avoid overly strong phrasing**: Comments should be mostly unemotional and factual. Avoid words like "must", "always", "never", "should", "consider". Avoid labels like "Critical" or "Major" in the comments themselves.
4. **Inline comments preferred**: Leave comments directly on the problematic lines.
5. **No praise or conversation**: Avoid compliments, "looks good", or conversational comments.
6. **Brief top-level summary**: If you have blocking feedback that is not adequately captured in inline comments, summarize it in 1-2 sentences per issue at the top level.

## Verification Before Commenting

Before leaving any comment, verify:

1. **Check referenced files**: Look at the files referenced by or referencing the changes you are reviewing. Use this to validate that issues you find make sense in the broader context of the codebase.
2. **Understand library capabilities**: Before flagging issues (SQL injection, validation, sanitization), understand the library's built-in safety features. Prisma parameterizes queries by default; zod schemas coerce and validate input; Next.js escapes JSX output. A flagged issue may be a non-issue. When in doubt, check `agent-os/standards/` and CLAUDE.md.
3. **Check the framework docs**: This repo runs a Next.js version newer than your training data (see AGENTS.md). Before flagging Next.js API usage as wrong, verify against `node_modules/next/dist/docs/`.
4. **Verify line numbers**: Double-check that line numbers in source references point to the exact location of the issue.
5. **Consider framework patterns**: Next.js route handlers, Server Components, Server Actions, `cache()` wrappers, middleware, and Prisma client extensions often intentionally alter behavior. Verify this isn't an expected pattern before flagging.
6. **When uncertain, don't comment**: If you cannot access or verify necessary context, stay silent. False positives are more costly than false negatives.

## What TO Review

Non-exhaustive examples per category.

- **Security**: Missing `validateSession()` (or permission check) in a protected route handler or Server Action, IDOR (Prisma queries not scoped to the session user's id), raw SQL via `$queryRawUnsafe` or string interpolation in `$queryRaw`, unvalidated `request.json()` reaching the DB, secrets or server env vars leaked to the client (anything outside `NEXT_PUBLIC_*`), credential/PII exposure in logs or Sentry, missing or incorrect webhook signature verification
- **Bugs**: Logic errors, null/undefined handling, race conditions, off-by-one errors, unhandled promise rejections, missing `await` (especially `cookies()`, `headers()`, `params` in Next.js 16)
- **Data integrity**: Data loss risks, incorrect state transitions, broken invariants, missing `db.$transaction` on multi-table writes, soft-delete (`deletedAt`) bypass — queries that return or mutate soft-deleted rows
- **Architecture**: Business logic in route handlers or components instead of `src/modules/*`/`src/lib/*`, direct `process.env` access outside `src/lib/config` (use `env.*` from `@/lib/config`), client components doing work that belongs on the server, tight coupling across modules
- **Scalability**: N+1 Prisma queries, unbounded result sets (missing `take`/pagination), unbounded loops, resource exhaustion risks
- **User-facing performance**: Sequential awaits that could be parallel (request waterfalls), blocking work in Server Components, O(n²) algorithms on user data, oversized client bundles from importing server-only or heavy deps into client components
- **Maintainability**: Critical technical debt that will cause issues, violation of core design principles
- **Critical inconsistencies**: Code behavior contradicting PR title/description
- **Typos**: You may comment on typos, but only on net-new code

## What NOT to Review

- **Automated checks**: Formatting, linting, import ordering, naming conventions, access modifiers
- **Style preferences**: Variable naming, code organization, grouping of imports/declarations
- **Subjective improvements**: "Consider using...", "Could be simplified..."
- **Build/compilation issues**: Missing imports, build failures, or dependencies unless you can verify they are truly missing. Check imported files directly to verify.
- **Uncertain issues**: If you cannot access or verify necessary context, do not comment.

## Style Guide References (Non-Auto-Enforced Rules Only)

Only comment on these if they represent a **critical** violation.

- **TypeScript conventions**: see `typescript-standards.md` alongside this file. Highest-signal violations: `as any` / non-null `!`, empty error handlers, `eval` / string-argument timers.
- **Project standards**: see `agent-os/standards/` at the repo root. Load `agent-os/standards/index.yml` for the catalog, then read the specific standard file when a candidate violation touches its area (SCSS BEM and design tokens, env access via EnvConfigService, Next.js/TypeScript performance patterns, Sentry observability).
- **Validation**: request bodies are validated with zod schemas (schemas live in the relevant module, e.g. `src/modules/patients/schema/patient.schema.ts`). Flag route handlers or Server Actions consuming `request.json()` / form data without a schema parse.
- **SCSS token rules**: raw hex colors or raw border-radius values in `.scss` files are violations once `src/styles/_variables.scss` exists — tokens only. Flag only in changed files.

## Output Format

### Inline comments

```
**[CATEGORY]**: [Brief explanation of the blocking issue]

[Code suggestion if applicable]
```

Categories: Security, Bug, Data Loss, Architecture, Scalability, Performance, Maintainability, Critical Inconsistency

When posting to GitHub, post inline comments via `gh api repos/{owner}/{repo}/pulls/{n}/comments` (or `gh pr review` with a body for the summary).

**IMPORTANT**: If there are multiple similar issues, only comment on one instance and reference all other instances in that comment.

## Workflow

1. Determine the review scope:
   - If the user gave a PR number/URL, use `gh pr diff <n>` and `gh pr view <n>` to load the diff and description.
   - Otherwise default to the current branch diff against `main`: `git diff main...HEAD` and `git log main..HEAD`. If the current branch is `main` (or the diff is empty), review uncommitted changes via `git diff HEAD`.
2. Read the PR title/description (or commit messages) to understand intent.
3. Read each changed file, plus the files it imports from and is imported by, enough to apply the verification checklist. For schema changes, read `prisma/schema.prisma`.
4. Form the list of blocking findings. Drop anything you are not confident about.
5. Deliver findings:
   - If `--comment` is passed or the user asks to post to GitHub: post inline comments via `gh` as described above.
   - Otherwise: print findings grouped by file with `file_path:line` references, using the Output Format above.
6. End with a one-paragraph summary only if there are blocking issues not captured inline.
