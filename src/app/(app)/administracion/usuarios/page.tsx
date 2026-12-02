import type { Metadata } from "next";
import { Can } from "@/components/Can/Can";
import { ButtonLink, PageContainer, PageHeader } from "@/components/ui";
import { can, requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import { listUsers } from "@/lib/users/queries";
import { usersSummary } from "./user-filters";
import { UsersTable } from "./UsersTable";

export const metadata: Metadata = { title: "Usuarios · Veterinaria" };

export default async function UsersPage() {
  const user = await requirePagePermission("users:read");
  const users = await listUsers();

  return (
    <PageContainer>
      <PageHeader
        title="Usuarios"
        description={usersSummary(users)}
        actions={
          <Can permission="users:manage">
            <ButtonLink href={ROUTES.admin.newUser} iconStart="plus">
              Nuevo usuario
            </ButtonLink>
          </Can>
        }
      />

      <UsersTable users={users} canManage={can(user, "users:manage")} />
    </PageContainer>
  );
}
