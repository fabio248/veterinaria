import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/authorize";
import { FormBuilder } from "@/modules/forms/components/builder/FormBuilder";
import { PageContainer, PageHeader } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import { FORMS_PERMISSION } from "@/modules/forms/constants";
import { CORE_FIELD_LABELS, scopeFromSlug } from "@/modules/forms/routes";
import { getBuilderState } from "@/modules/forms/service/form.service";

export const metadata: Metadata = { title: "Diseñar formulario · Veterinaria" };

/** The builder of one form. forms:manage is checked before anything loads. */
type FormBuilderPageProps = { params: Promise<{ formulario: string }>; searchParams: Promise<{ publicada?: string | string[] }> };

export default async function FormBuilderPage({ params, searchParams }: FormBuilderPageProps) {
  const user = await requirePagePermission(FORMS_PERMISSION);
  const [{ formulario }, { publicada }] = await Promise.all([params, searchParams]);
  const justPublished = typeof publicada === "string" && /^\d{1,6}$/.test(publicada) ? Number(publicada) : null;
  const scope = scopeFromSlug(formulario);
  if (!scope) notFound();
  const state = await getBuilderState(user, scope);

  return (
    <PageContainer width="md">
      <PageHeader
        back={{ href: ROUTES.admin.forms, label: "Formularios" }}
        title={`Formulario «${state.name}»`}
        description="Los cambios se guardan solos como borrador. Publica cuando estén listos."
      />
      {/* Keyed by versions: after publishing or discarding, the builder restarts from the server's state. */}
      <FormBuilder key={`${state.published.id}:${state.draft?.id ?? "none"}`} state={state} coreFields={CORE_FIELD_LABELS[scope]} justPublished={justPublished} />
    </PageContainer>
  );
}
