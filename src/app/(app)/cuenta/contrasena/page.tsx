import type { Metadata } from "next";
import { Card, PageContainer, PageHeader } from "@/components/ui";
import { authCopy } from "@/i18n/es/auth";
import { requireUser } from "@/lib/auth/authorize";
import { ChangePasswordForm } from "./ChangePasswordForm";

export const metadata: Metadata = { title: "Cambiar contraseña · Veterinaria" };

const copy = authCopy.accountPassword;

/** The signed-in user's own password. Any role: it's their account, no permission needed. */
export default async function AccountPasswordPage() {
  const user = await requireUser();

  return (
    <PageContainer width="sm">
      <PageHeader title={copy.title} description={copy.description} />
      <Card as="section" aria-label={copy.title}>
        <ChangePasswordForm email={user.email} />
      </Card>
    </PageContainer>
  );
}
