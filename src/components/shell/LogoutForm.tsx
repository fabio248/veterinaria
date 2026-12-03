'use client'

import { Button } from '@/components/ui'
import { shellCopy } from '@/i18n/es/shell'
import { logout } from '@/lib/auth/actions'
import { clearUserTabState } from '@/lib/navigation/tab-state'

/**
 * «Cerrar sesión». Before the server signs out, forgets what this tab kept for the user (the
 * «Llegada» search, the queue's view), so the next person at the computer doesn't see it.
 * Runs only when the sign-out goes ahead: an unsaved-changes prompt answered «Cancel» stops the
 * submit before it gets here.
 */
export function LogoutForm() {
  return (
    <form action={logout} onSubmit={clearUserTabState}>
      <Button type="submit" variant="ghost" fullWidth>
        {shellCopy.logout}
      </Button>
    </form>
  )
}
