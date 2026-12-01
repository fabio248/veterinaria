import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/shell/BrandMark";
import { authCopy } from "@/i18n/es/auth";
import { shellCopy } from "@/i18n/es/shell";
import { getCurrentUser } from "@/lib/auth/session";
import { ROUTES } from "@/lib/routes";
import clinicPhoto from "./clinic-photo.webp";
import { LoginForm } from "./LoginForm";
import styles from "./page.module.scss";

export const metadata: Metadata = { title: "Iniciar sesión · Veterinaria" };

const copy = authCopy.login;

export default async function LoginPage() {
  if (await getCurrentUser()) redirect(ROUTES.home);

  return (
    <main className={styles.login}>
      {/* Photo band on phones, left half from tablets up. The photo is decorative; the brand and
          tagline sit on surface-brand blocks so their contrast doesn't depend on the photo. */}
      <div className={styles["login__hero"]}>
        <Image
          src={clinicPhoto}
          alt=""
          fill
          // Full width on phones, half the viewport from the tablet breakpoint ($bp-tablet).
          sizes="(min-width: 768px) 50vw, 100vw"
          preload
          placeholder="blur"
          className={styles["login__photo"]}
        />
        <p className={styles["login__brand"]} data-surface="brand">
          <BrandMark className={styles["login__brand-mark"]} />
          {shellCopy.appShortName}
        </p>
        <div className={styles["login__caption"]} data-surface="brand">
          <p className={styles["login__tagline"]}>{copy.tagline}</p>
          <p className={styles["login__tagline-detail"]}>{copy.taglineDetail}</p>
        </div>
      </div>

      <section aria-labelledby="login-title" className={styles["login__panel"]}>
        <div className={styles["login__content"]}>
          <div className={styles["login__heading"]}>
            <h1 id="login-title" className={styles["login__title"]}>
              {copy.title}
            </h1>
            <p className={styles["login__subtitle"]}>{copy.subtitle}</p>
          </div>
          <LoginForm />
          <p className={styles["login__note"]}>{copy.forgotPassword}</p>
        </div>
      </section>
    </main>
  );
}
