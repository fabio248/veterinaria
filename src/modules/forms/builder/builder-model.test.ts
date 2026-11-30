import { describe, expect, it } from "vitest";
import { FIELD_TYPE } from "../constants";
import { DEFAULT_CONSULTATION_FORM } from "../definition/default-forms";
import { formSchemaV1, type FormDefinitionV1 } from "../definition/schema";
import {
  addOptions,
  addSection,
  changeType,
  duplicateField,
  findField,
  insertField,
  moveField,
  newField,
  placeField,
  publishedOptionKeys,
  renameOption,
  replaceField,
  restoreField,
  retireField,
  setExclusiveOption,
  updateField,
  type BuilderContext,
} from "./builder-model";

const published = DEFAULT_CONSULTATION_FORM;
const ctx: BuilderContext = {
  publishedKeyTypes: Object.fromEntries(published.sections.flatMap((section) => section.fields).map((field) => [field.key, field.type])),
  publishedOptionKeys: publishedOptionKeys(published),
};
const keys = (definition: FormDefinitionV1) => definition.sections.map((section) => section.fields.map((field) => field.key));

describe("builder model", () => {
  it("adds a question whose key follows its label until published", () => {
    const field = newField(published, ctx, FIELD_TYPE.SELECT);
    expect(field).toMatchObject({ key: "pregunta_sin_titulo", options: [{ label: "Opción 1" }, { label: "Opción 2" }] });
    let definition = insertField(published, "resultado", field, "diagnostico_definitivo");
    const renamed = updateField(definition, ctx, field.key, { label: "Pronóstico", required: true });
    definition = renamed.definition;
    expect(renamed.key).toBe("pronostico");
    expect(keys(definition)[2]).toEqual(["diagnostico_definitivo", "pronostico", "requirio_referencia", "fecha_seguimiento"]);
    expect(formSchemaV1.safeParse(definition).success).toBe(true);
  });

  it("keeps the key of a published question when its label changes", () => {
    const { definition, key } = updateField(published, ctx, "coloracion_mucosas", { label: "Mucosas" });
    expect(key).toBe("coloracion_mucosas");
    expect(findField(definition, key)?.field.label).toBe("Mucosas");
  });

  it("never reuses a published key, even after retiring it", () => {
    const retired = retireField(published, "condicion_corporal");
    const field = newField(retired, ctx, FIELD_TYPE.SHORT_TEXT, "Condición corporal");
    expect(field.key).toBe("condicion_corporal_2");
  });

  it("options: paste a list, rename (unpublished keys follow), exclusive", () => {
    let definition = insertField(published, "resultado", newField(published, ctx, FIELD_TYPE.MULTISELECT));
    definition = addOptions(definition, "pregunta_sin_titulo", ["Hemograma", "", " Orina ", "Ninguno"]);
    const options = () => findField(definition, "pregunta_sin_titulo")!.field.options!;
    expect(options().map((option) => option.label)).toEqual(["Opción 1", "Opción 2", "Hemograma", "Orina", "Ninguno"]);
    definition = renameOption(definition, ctx, "pregunta_sin_titulo", "opcion_1", "Heces");
    expect(options()[0]).toEqual({ key: "heces", label: "Heces" });
    definition = setExclusiveOption(definition, "pregunta_sin_titulo", "ninguno");
    expect(options().filter((option) => option.exclusive).map((option) => option.key)).toEqual(["ninguno"]);
    // Published option keys stay.
    const renamed = renameOption(published, ctx, "coloracion_mucosas", "rosadas", "Rosa");
    expect(findField(renamed, "coloracion_mucosas")!.field.options![0]).toEqual({ key: "rosadas", label: "Rosa" });
  });

  it("type: changes in place before publishing, «Reemplazar» after", () => {
    const definition = insertField(published, "resultado", newField(published, ctx, FIELD_TYPE.SHORT_TEXT));
    const changed = changeType(definition, ctx, "pregunta_sin_titulo", FIELD_TYPE.SELECT);
    expect(findField(changed, "pregunta_sin_titulo")?.field.options).toHaveLength(2);
    expect(() => changeType(published, ctx, "fecha_seguimiento", FIELD_TYPE.SHORT_TEXT)).toThrow();

    const replaced = replaceField(published, ctx, "fecha_seguimiento", FIELD_TYPE.SHORT_TEXT);
    expect(replaced.key).toBe("fecha_de_seguimiento");
    expect(findField(replaced.definition, "fecha_seguimiento")).toBeNull();
    expect(findField(replaced.definition, replaced.key)?.field).toMatchObject({ type: FIELD_TYPE.SHORT_TEXT, label: "Fecha de seguimiento" });
  });

  it("duplicate, retire and restore", () => {
    const duplicated = duplicateField(published, ctx, "coloracion_mucosas");
    expect(findField(duplicated.definition, duplicated.key)?.field.label).toBe("Coloración de mucosas (copia)");
    expect(keys(duplicated.definition)[0].slice(0, 2)).toEqual(["coloracion_mucosas", duplicated.key]);

    const old = findField(published, "deshidratacion")!.field;
    const retired = retireField(published, "deshidratacion");
    expect(findField(retired, "deshidratacion")).toBeNull();
    expect(findField(restoreField(retired, old, "constantes_fisiologicas"), "deshidratacion")?.field).toEqual(old);
  });

  it("moves across sections at the edges and places by drag and drop", () => {
    const up = moveField(published, "examenes_consulta", -1);
    expect(keys(up)[0]).toContain("examenes_consulta");
    expect(keys(up)[1]).not.toContain("examenes_consulta");
    const dropped = placeField(published, "fecha_seguimiento", "constantes_fisiologicas", 0);
    expect(keys(dropped)[0][0]).toBe("fecha_seguimiento");
  });

  it("adds a section with a unique key", () => {
    const { definition, key } = addSection(published, ctx, "examenes");
    expect(key).toBe("seccion_sin_titulo");
    expect(definition.sections.map((section) => section.key)).toEqual(["constantes_fisiologicas", "examenes", key, "resultado"]);
  });
});
