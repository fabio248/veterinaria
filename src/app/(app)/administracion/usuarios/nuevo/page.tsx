import type { Metadata } from "next";
import { Card, PageContainer, PageHeader } from "@/components/ui";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { listRoleOptions } from "@/lib/users/queries";
import { CreateUserForm } from "./CreateUserForm";

export const metadata: Metadata = { title: "Nuevo usuario · Veterinaria" };

export default async function NewUserPage() {
  await requirePagePermission("users:manage");
  const roles = await listRoleOptions();

  return (
    <PageContainer width="sm">
      <PageHeader
        back={{ href: ROUTES.admin.users, label: "Usuarios" }}
        title="Nuevo usuario"
        description="Recibirá un correo para crear su propia contraseña."
      />
      <Card as="section" aria-label="Datos del usuario">
        <CreateUserForm roles={roles} />
      </Card>
    </PageContainer>
  );
}
