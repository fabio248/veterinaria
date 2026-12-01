import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth/session";
import { ROUTES } from "@/lib/routes";
import { LoginForm } from "./LoginForm";
import styles from "./page.module.scss";

export const metadata: Metadata = { title: "Iniciar sesión · Veterinaria" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect(ROUTES.home);

  return (
    <main className={styles.page}>
      <Card as="section" padding="lg" aria-labelledby="login-title" className={styles.card}>
        {/* Own spacing on an inner element: overriding the Card's gap would depend on stylesheet order. */}
        <div className={styles.content}>
          <div>
            <h1 id="login-title">Iniciar sesión</h1>
            <p className={styles.subtitle}>Ingresa con la cuenta que te asignó la administración.</p>
          </div>
          <LoginForm />
        </div>
      </Card>
    </main>
  );
}
