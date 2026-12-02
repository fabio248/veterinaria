import type { Metadata } from "next";
import { ButtonLink, Icon } from "@/components/ui";
import { authCopy } from "@/i18n/es/auth";
import { ROUTES } from "@/lib/routes";
import styles from "./page.module.scss";

export const metadata: Metadata = { title: "Sin acceso · Veterinaria" };

const copy = authCopy.forbidden;

/** Shown when a signed-in user opens a page they lack permission for. */
export default function ForbiddenPage() {
  return (
    <section aria-labelledby="forbidden-title" className={styles.forbidden}>
      <span className={styles["forbidden__icon"]}>
        <Icon name="lock" size={32} />
      </span>
      <h1 id="forbidden-title" className={styles["forbidden__title"]}>
        {copy.title}
      </h1>
      <p className={styles["forbidden__text"]}>{copy.description}</p>
      <ButtonLink href={ROUTES.home} size="lg" className={styles["forbidden__action"]}>
        {copy.backHome}
      </ButtonLink>
    </section>
  );
}
