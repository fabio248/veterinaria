import type { IconName } from '@/components/ui'
import { shellCopy } from '@/i18n/es/shell'
import type { PermissionKey } from '@/lib/auth/types'
import { ROUTES } from '@/lib/routes'

/**
 * A top-level destination of the app shell. `main` items are the phone tab bar's tabs; `admin`
 * items go under «Administración» in the sidebar and into the «Más» sheet on phones.
 */
export type ShellNavItem = {
  href: string
  label: string
  icon: IconName
  group: 'main' | 'admin'
}

const ITEMS: ReadonlyArray<ShellNavItem & { permission?: PermissionKey }> = [
  { href: ROUTES.arrival, label: shellCopy.nav.arrival, icon: 'arrival', group: 'main' },
  { href: ROUTES.queue, label: shellCopy.nav.queue, icon: 'queue', group: 'main' },
  { href: ROUTES.records, label: shellCopy.nav.records, icon: 'folder', group: 'main', permission: 'patients:read' },
  { href: ROUTES.admin.users, label: shellCopy.admin.users, icon: 'user', group: 'admin', permission: 'users:read' },
  { href: ROUTES.admin.auditLog, label: shellCopy.admin.auditLog, icon: 'clock', group: 'admin', permission: 'audit:read' },
  { href: ROUTES.admin.forms, label: shellCopy.admin.forms, icon: 'edit', group: 'admin', permission: 'forms:manage' },
]

/**
 * The destinations this user may open. Pass `(permission) => can(user, permission)`: hiding a
 * link is cosmetic, each page still checks its own permission.
 */
export function buildShellNav(hasPermission: (permission: PermissionKey) => boolean): ShellNavItem[] {
  return ITEMS.filter((item) => !item.permission || hasPermission(item.permission)).map(
    ({ href, label, icon, group }) => ({ href, label, icon, group }),
  )
}

/** Whether `href` is the current page or one of its nested routes (`/administracion/usuarios/123`). */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

/** Up to two initials for the account avatar («Admin Dev» → «AD»). */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase('es'))
    .join('')
}
