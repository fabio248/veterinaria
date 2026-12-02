import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/AuthScreen";
import { ButtonLink } from "@/components/ui";
import { authCopy } from "@/i18n/es/auth";
import { setPasswordWithLink } from "@/lib/auth/password-actions";
import { findPasswordLinkUser } from "@/lib/auth/password-links";
import { ROUTES } from "@/lib/routes";
import { SetPasswordForm } from "./SetPasswordForm";

export const metadata: Metadata = { title: "Crear contraseña · Veterinaria" };

const copy = authCopy.setPassword;

/** Public: where invite and reset emails link to. The token in the URL is the only credential. */
export default async function SetPasswordPage({ searchParams }: PageProps<"/nueva-contrasena">) {
  const { token } = await searchParams;
  const linkToken = typeof token === "string" ? token : "";
  const user = await findPasswordLinkUser(linkToken);

  if (!user) {
    return (
      <AuthScreen title={copy.invalidTitle} subtitle={copy.invalidSubtitle}>
        <ButtonLink href={ROUTES.login} size="lg" fullWidth>
          {copy.backToLogin}
        </ButtonLink>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title={user.kind === "invite" ? copy.inviteTitle : copy.resetTitle}
      subtitle={copy.subtitle(user.name, user.email)}
    >
      <SetPasswordForm email={user.email} action={setPasswordWithLink.bind(null, linkToken)} />
    </AuthScreen>
  );
}
