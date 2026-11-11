import { redirect } from "next/navigation";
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
