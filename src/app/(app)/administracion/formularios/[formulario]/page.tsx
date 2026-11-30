import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/lib/auth/authorize";
import { FormBuilder } from "@/modules/forms/components/builder/FormBuilder";
import styles from "@/modules/forms/components/builder/builder.module.scss";
import { FORMS_PERMISSION } from "@/modules/forms/constants";
import { CORE_FIELD_LABELS, scopeFromSlug } from "@/modules/forms/routes";
import { getBuilderState } from "@/modules/forms/service/form.service";

export const metadata: Metadata = { title: "Diseñar formulario · Veterinaria" };

/** The builder of one form. forms:manage is checked before anything loads. */
type FormBuilderPageProps = { params: Promise<{ formulario: string }> };

export default async function FormBuilderPage({ params }: FormBuilderPageProps) {
  const user = await requirePagePermission(FORMS_PERMISSION);
  const { formulario } = await params;
  const scope = scopeFromSlug(formulario);
  if (!scope) notFound();
  const state = await getBuilderState(user, scope);

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h1>Formulario «{state.name}»</h1>
        <p className={styles.meta}>Los cambios se guardan solos como borrador. Publica cuando estén listos.</p>
      </div>
      {/* Keyed by versions: after publishing or discarding, the builder restarts from the server's state. */}
      <FormBuilder key={`${state.published.id}:${state.draft?.id ?? "none"}`} state={state} coreFields={CORE_FIELD_LABELS[scope]} />
    </div>
  );
}
