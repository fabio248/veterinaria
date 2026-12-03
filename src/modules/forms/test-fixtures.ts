/**
 * Test data for the forms module: the seeded «Consulta» form plus the kinds of
 * questions the builder must handle that the seed no longer has (single-choice
 * selects in their own first section, a date). Mucosas and deshidratación are
 * fixed fields of the consultation now; here they are only realistic sample
 * questions. Tests publish it inside their rolled-back transaction.
 */
import { FIELD_TYPE } from "./constants";
import { DEFAULT_CONSULTATION_FORM } from "./definition/default-forms";
import type { FormDefinitionV1 } from "./definition/schema";

const SAMPLE_SECTION: FormDefinitionV1["sections"][number] = {
  key: "constantes_fisiologicas",
  title: "Constantes fisiológicas",
  description: "Completan los signos vitales de arriba.",
  fields: [
    {
      key: "coloracion_mucosas",
      type: FIELD_TYPE.SELECT,
      label: "Coloración de mucosas",
      required: false,
      options: [
        { key: "rosadas", label: "Rosadas" },
        { key: "rosadas_palidas", label: "Rosadas pálidas" },
        { key: "ictericas", label: "Ictéricas" },
        { key: "cianoticas", label: "Cianóticas" },
      ],
    },
    {
      key: "deshidratacion",
      type: FIELD_TYPE.SELECT,
      label: "% de deshidratación",
      help: "Porcentaje estimado.",
      required: false,
      // Exactly as the clinic's Google Form writes them, overlap at 11 included: the clinic's call.
      options: [
        { key: "menos_5", label: "< 5" },
        { key: "5_6", label: "5 - 6" },
        { key: "7_8", label: "7 - 8" },
        { key: "9_11", label: "9 - 11" },
        { key: "11_15", label: "11 - 15" },
      ],
    },
  ],
};

export const TEST_CONSULTATION_FORM: FormDefinitionV1 = {
  ...DEFAULT_CONSULTATION_FORM,
  sections: DEFAULT_CONSULTATION_FORM.sections.reduce<
    FormDefinitionV1["sections"]
  >(
    (sections, section) => [
      ...sections,
      section.key === "resultado"
        ? {
            ...section,
            fields: [
              ...section.fields,
              {
                key: "fecha_seguimiento",
                type: FIELD_TYPE.DATE,
                label: "Fecha de seguimiento",
                required: false,
              },
            ],
          }
        : section,
    ],
    [SAMPLE_SECTION],
  ),
};
