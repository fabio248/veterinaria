import type { Metadata } from "next";
import { ButtonLink, Card } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import styles from "./page.module.scss";

export const metadata: Metadata = { title: "Sin acceso · Veterinaria" };

/** Shown when a signed-in user opens a page they lack permission for. */
export default function ForbiddenPage() {
  return (
    <div className={styles.page}>
      <Card as="section" padding="lg" aria-labelledby="forbidden-title" className={styles.card}>
        <div className={styles.content}>
          <h1 id="forbidden-title">Sin acceso</h1>
          <p className={styles.text}>
            Tu cuenta no tiene permiso para ver esta página. Si crees que deberías tenerlo, pide a la
            administración que revise tu rol.
          </p>
          <ButtonLink href={ROUTES.home} variant="secondary" className={styles.action}>
            Volver al inicio
          </ButtonLink>
        </div>
      </Card>
    </div>
  );
}
