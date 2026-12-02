import { ThemeToggle } from '@/components/ThemeToggle/ThemeToggle'
import { Button, ButtonLink } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { shellCopy } from '@/i18n/es/shell'
import { logout } from '@/lib/auth/actions'
import { ROUTES } from '@/lib/routes'

import styles from './shell-account.module.scss'

type ShellAccountDetailsProps = {
  user: { name: string; roleName: string }
}

/**
 * Who is signed in, the theme, «Ayuda», «Cambiar contraseña» and «Cerrar sesión». One element, shown both in the account menu
 * and in the phone «Más» sheet, so the logic lives in one place.
 */
export function ShellAccountDetails({ user }: ShellAccountDetailsProps) {
  return (
    <>
      <p className={styles['shell-account__user']}>
        {user.name} <span className={styles['shell-account__role']}>· {user.roleName}</span>
      </p>

      <div className={styles['shell-account__section']}>
        <p className={styles['shell-account__label']}>{shellCopy.themeLabel}</p>
        <ThemeToggle />
      </div>

      <div className={cx(styles['shell-account__section'], styles['shell-account__actions'])}>
        <ButtonLink href={ROUTES.help} variant="ghost" fullWidth>
          {shellCopy.help}
        </ButtonLink>
        <ButtonLink href={ROUTES.accountPassword} variant="ghost" fullWidth>
          {shellCopy.changePassword}
        </ButtonLink>
        <form action={logout}>
          <Button type="submit" variant="ghost" fullWidth>
            {shellCopy.logout}
          </Button>
        </form>
      </div>
    </>
  )
}
