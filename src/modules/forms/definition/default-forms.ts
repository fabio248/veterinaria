/**
 * Version 1 of the two forms, as seeded by the migration
 * 20261130120100_seed_default_forms. They mirror the clinic's real Google Form
 * and paper expediente (agent-os/specs/2026-11-30-expediente-form-builder/
 * field-inventory.md). Admins change them in the builder; this file only
 * documents (and tests) what the migration inserted. Never edit it to change
 * the live forms.
 */
import { FIELD_TYPE, FORM_SCHEMA_VERSION } from "../constants";
import type { FormDefinitionV1 } from "./schema";

const NOT_DONE = { key: "no_se_realizo", label: "No se realizó", exclusive: true } as const;

export const DEFAULT_CONSULTATION_FORM_NAME = "Consulta";
export const DEFAULT_PATIENT_FORM_NAME = "Datos del paciente";

export const DEFAULT_CONSULTATION_FORM: FormDefinitionV1 = {
  schemaVersion: FORM_SCHEMA_VERSION,
  sections: [
    {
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
          // The Google Form's buckets overlapped at 11 and stopped at 15 (round-2 inventory).
          help: "Porcentaje estimado.",
          required: false,
          options: [
            { key: "menos_5", label: "< 5 %" },
            { key: "5_6", label: "5 – 6 %" },
            { key: "7_8", label: "7 – 8 %" },
            { key: "9_10", label: "9 – 10 %" },
            { key: "11_15", label: "11 – 15 %" },
            { key: "mas_15", label: "> 15 %" },
          ],
        },
        {
          key: "condicion_corporal",
          type: FIELD_TYPE.SELECT,
          label: "Condición corporal",
          help: "Escala de 1 a 5. Se puede cambiar en el diseñador de formularios.",
          required: false,
          options: [
            { key: "cc_1", label: "1 – Caquéctico" },
            { key: "cc_2", label: "2 – Delgado" },
            { key: "cc_3", label: "3 – Ideal" },
            { key: "cc_4", label: "4 – Sobrepeso" },
            { key: "cc_5", label: "5 – Obeso" },
          ],
        },
      ],
    },
    {
      key: "examenes",
      title: "Exámenes",
      fields: [
        {
          key: "examenes_consulta",
          type: FIELD_TYPE.MULTISELECT,
          label: "Exámenes realizados durante la consulta",
          required: false,
          allowOther: true,
          options: [
            { key: "heces", label: "Examen general de heces" },
            { key: "raspado_piel", label: "Raspado de piel (KOH)" },
            { key: "citologia", label: "Citología" },
            { key: "us_afast", label: "Ultrasonografía (A-FAST)" },
            { key: "us_tfast", label: "Ultrasonografía (T-FAST)" },
            NOT_DONE,
          ],
        },
        {
          key: "examenes_referidos",
          type: FIELD_TYPE.MULTISELECT,
          label: "Exámenes referidos",
          help: "Exámenes que se hacen fuera de la clínica.",
          required: false,
          allowOther: true,
          options: [
            { key: "hemograma", label: "Hemograma" },
            { key: "frotis", label: "Frotis" },
            { key: "quimicas", label: "Químicas sanguíneas" },
            { key: "cultivo", label: "Cultivo (secreciones varias)" },
            { key: "radiografia", label: "Radiografía" },
            { key: "ultrasonografia", label: "Ultrasonografía" },
            { key: "ecocardiografia", label: "Ecocardiografía" },
            { key: "orina", label: "General de orina" },
            { key: "biopsia", label: "Biopsia / CAAF" },
            { key: "snap_parvo", label: "Test SNAP Parvo/Corona" },
            { key: "snap_moquillo", label: "Test SNAP Moquillo/Adenovirus" },
            { key: "snap_fiv", label: "Test SNAP FIV/FeLV" },
            { key: "snap_ehrlichia", label: "Test SNAP Ehrlichia/Anaplasma" },
            NOT_DONE,
          ],
        },
        {
          key: "muestras_tomadas",
          type: FIELD_TYPE.MULTISELECT,
          label: "Resumen de muestras tomadas",
          required: false,
          allowOther: true,
          options: [
            { key: "sangre_morado", label: "Sangre (tubo morado)" },
            { key: "sangre_rojo", label: "Sangre (tubo rojo/amarillo)" },
            { key: "heces", label: "Heces" },
            { key: "orina", label: "Orina" },
            { key: "cultivo", label: "Cultivo" },
            NOT_DONE,
          ],
        },
      ],
    },
    {
      key: "resultado",
      title: "Resultado",
      fields: [
        { key: "diagnostico_definitivo", type: FIELD_TYPE.LONG_TEXT, label: "Diagnóstico definitivo", required: false },
        {
          key: "requirio_referencia",
          type: FIELD_TYPE.BOOLEAN,
          label: "¿Paciente requirió referencia?",
          required: false,
          detailWhenYes: { label: "Especifique" },
        },
        { key: "fecha_seguimiento", type: FIELD_TYPE.DATE, label: "Fecha de seguimiento", required: false },
      ],
    },
  ],
};

export const DEFAULT_PATIENT_FORM: FormDefinitionV1 = {
  schemaVersion: FORM_SCHEMA_VERSION,
  sections: [
    {
      key: "datos",
      title: "Datos del paciente",
      fields: [
        {
          key: "alergias",
          type: FIELD_TYPE.LONG_TEXT,
          label: "Alergias",
          help: "Medicamentos, alimentos u otros. Escriba «Ninguna conocida» si no tiene.",
          required: false,
        },
        {
          key: "estado_reproductivo",
          type: FIELD_TYPE.SELECT,
          label: "Estado reproductivo",
          required: false,
          options: [
            { key: "entero", label: "Entero" },
            { key: "castrado", label: "Castrado / esterilizada" },
            { key: "desconocido", label: "No se sabe" },
          ],
        },
        { key: "color", type: FIELD_TYPE.SHORT_TEXT, label: "Color", required: false },
      ],
    },
    {
      key: "manejo",
      title: "Comportamiento y manejo",
      fields: [
        {
          key: "comportamiento",
          type: FIELD_TYPE.MULTISELECT,
          label: "Comportamiento / manejo",
          help: "Como los collares de la clínica.",
          required: false,
          options: [
            { key: "precaucion", label: "Precaución" },
            { key: "nervioso", label: "Nervioso" },
            { key: "amistoso", label: "Amistoso" },
            { key: "no_amistoso", label: "No amistoso" },
            { key: "no_alimentar", label: "No alimentar" },
            { key: "entrenado", label: "Entrenado" },
            { key: "discapacidad", label: "Con discapacidad" },
          ],
        },
        { key: "requiere_bozal", type: FIELD_TYPE.BOOLEAN, label: "Requiere bozal", required: false },
        { key: "necesidades_especiales", type: FIELD_TYPE.LONG_TEXT, label: "Necesidades especiales", required: false },
        { key: "observaciones", type: FIELD_TYPE.LONG_TEXT, label: "Observaciones", required: false },
      ],
    },
  ],
};
