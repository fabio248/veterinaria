import { cookies } from 'next/headers'

import { AppShell } from '@/components/shell/AppShell'
import { buildShellNav } from '@/components/shell/nav'
import { parseSidebarState, sidebarCookieName } from '@/components/shell/sidebar-cookie'
import { can, requireUser } from '@/lib/auth/authorize'

/**
 * Every page in this group requires a valid session. Each page still checks its own
 * permission (layouts don't re-run on navigation; see docs/auth.md).
 */
export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const user = await requireUser()

  // Hiding a destination is cosmetic: each page checks its own permission.
  const navItems = buildShellNav((permission) => can(user, permission))

  // The sidebar's state is remembered per user in a cookie and read here, so the first render
  // already has the right width (no flash). The client writes it when toggled.
  const cookieName = sidebarCookieName(user.id)
  const sidebarState = parseSidebarState((await cookies()).get(cookieName)?.value)

  return (
    <AppShell
      user={{ name: user.name, roleName: user.role.name }}
      navItems={navItems}
      sidebarState={sidebarState}
      sidebarCookieName={cookieName}
    >
      {children}
    </AppShell>
  )
}
