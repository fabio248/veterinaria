import type { Metadata } from "next";
import Link from "next/link";
import { ROUTES } from "@/lib/routes";
import styles from "./page.module.scss";

export const metadata: Metadata = { title: "Sin acceso · Veterinaria" };

/** Shown when a signed-in user opens a page they lack permission for. */
export default function ForbiddenPage() {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="forbidden-title">
        <h1 id="forbidden-title" className={styles.title}>
          Sin acceso
        </h1>
        <p className={styles.text}>
          Tu cuenta no tiene permiso para ver esta página. Si crees que deberías tenerlo, pide a la
          administración que revise tu rol.
        </p>
        <Link href={ROUTES.home} className={styles.link}>
          Volver al inicio
        </Link>
      </section>
    </main>
  );
}
