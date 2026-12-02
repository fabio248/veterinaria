import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/auth/AuthScreen";
import { Alert } from "@/components/ui";
import { authCopy } from "@/i18n/es/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { ROUTES } from "@/lib/routes";
import { getLoginPhoto } from "@/lib/unsplash/login-photo";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Iniciar sesión · Veterinaria" };

const copy = authCopy.login;

export default async function LoginPage({ searchParams }: PageProps<"/iniciar-sesion">) {
  if (await getCurrentUser()) redirect(ROUTES.home);
  // Set by ROUTES.loginAfterPasswordSet once a password was created from an emailed link.
  const [{ contrasena }, photo] = await Promise.all([searchParams, getLoginPhoto()]);

  return (
    <AuthScreen title={copy.title} subtitle={copy.subtitle} note={copy.forgotPassword} photo={photo}>
      {contrasena === "lista" && (
        <Alert tone="success" role="status">
          {copy.passwordSet}
        </Alert>
      )}
      <LoginForm />
    </AuthScreen>
  );
}
