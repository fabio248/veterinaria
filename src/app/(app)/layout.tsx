import Link from "next/link";
import { redirect } from "next/navigation";
import { Can } from "@/components/Can/Can";
import { logout } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { ROUTES } from "@/lib/routes";
import styles from "./layout.module.scss";

/** Every page in this group requires a valid session. */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  if (!user) redirect(ROUTES.login);

  return (
    <>
      <header className={styles.header}>
        <nav aria-label="Principal" className={styles.nav}>
          <Link href={ROUTES.home}>Inicio</Link>
          <Can permission="users:read">
            <Link href={ROUTES.admin.users}>Usuarios</Link>
          </Can>
          <Can permission="audit:read">
            <Link href={ROUTES.admin.auditLog}>Bitácora</Link>
          </Can>
        </nav>
        <span className={styles.user}>
          {user.name} <span className={styles.role}>· {user.role.name}</span>
        </span>
        <form action={logout}>
          <button type="submit" className={styles.logout}>
            Cerrar sesión
          </button>
        </form>
      </header>
      {children}
    </>
  );
}
