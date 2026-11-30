import type { Metadata } from "next";
import Link from "next/link";
import { FormScope } from "@/generated/prisma/enums";
import { requirePagePermission } from "@/lib/auth/authorize";
import { ROUTES } from "@/lib/routes";
import styles from "@/modules/forms/components/builder/builder.module.scss";
import { FORMS_PERMISSION } from "@/modules/forms/constants";
import { FORM_SLUG } from "@/modules/forms/routes";
import { getBuilderState } from "@/modules/forms/service/form.service";

export const metadata: Metadata = { title: "Formularios · Veterinaria" };

const DESCRIPTION: Record<FormScope, string> = {
  CONSULTATION: "Preguntas adicionales de cada consulta (constantes, exámenes, resultado…).",
  PATIENT: "Datos del paciente que se guardan una vez y se actualizan (alergias, comportamiento…).",
};

/** The configurable forms of the expediente. forms:manage only. */
export default async function FormsPage() {
  const user = await requirePagePermission(FORMS_PERMISSION);
  const states = await Promise.all([getBuilderState(user, FormScope.CONSULTATION), getBuilderState(user, FormScope.PATIENT)]);

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h1>Formularios del expediente</h1>
        <p className={styles.meta}>Agrega, retira u ordena preguntas. Los cambios llegan a las consultas nuevas al publicar; lo ya registrado se conserva.</p>
      </div>
      <ul className={styles.forms}>
        {states.map((state) => (
          <li key={state.scope} className={styles.formItem}>
            <div>
              <h2>{state.name}</h2>
              <p className={styles.meta}>{DESCRIPTION[state.scope]}</p>
              <p className={styles.meta}>
                Versión {state.published.number} publicada
                {state.published.publishedAt ? ` el ${new Date(state.published.publishedAt).toLocaleDateString("es-SV")}` : ""}
                {state.draft ? " · hay cambios sin publicar" : ""}
              </p>
            </div>
            <Link href={ROUTES.admin.form(FORM_SLUG[state.scope])} className={styles.primary}>
              Editar «{state.name}»
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
