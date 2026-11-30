import { AppShell } from '@/components/shell/AppShell'
import { shellCopy } from '@/i18n/es/shell'
import { can, requireUser } from '@/lib/auth/authorize'
import { ROUTES } from '@/lib/routes'

/**
 * Every page in this group requires a valid session. Each page still checks its own
 * permission (layouts don't re-run on navigation; see docs/auth.md).
 */
export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const user = await requireUser()

  const adminLinks = [
    can(user, 'users:read') ? { href: ROUTES.admin.users, label: shellCopy.admin.users } : null,
    can(user, 'audit:read') ? { href: ROUTES.admin.auditLog, label: shellCopy.admin.auditLog } : null,
    can(user, 'forms:manage') ? { href: ROUTES.admin.forms, label: shellCopy.admin.forms } : null,
  ].filter((link) => link !== null)

  return (
    <AppShell user={{ name: user.name, roleName: user.role.name }} adminLinks={adminLinks}>
      {children}
    </AppShell>
  )
}
