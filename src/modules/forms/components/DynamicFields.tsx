"use client";

import { useId, useState } from "react";
import { Button, Card, Choice, ChoiceGroup, Field, Input, Textarea } from "@/components/ui";
import { FIELD_TYPE } from "../constants";
import type { FieldDefinition, FormDefinitionV1 } from "../definition/schema";
import { isEmptyUi, type UiValue, type UiValues } from "../definition/ui-values";
import { fieldErrorKey } from "../definition/values";
import styles from "./fields.module.scss";

/** Long option lists get a filter box. */
const FILTER_OPTIONS_ABOVE = 8;

export type DynamicFieldsProps = {
  definition: FormDefinitionV1;
  values: UiValues;
  onChange: (key: string, value: UiValue | undefined) => void;
  /** Server messages keyed `fieldValues.<key>`. */
  errors?: Partial<Record<string, readonly string[]>>;
  /** Prefix of control ids; unique on the page. */
  idPrefix: string;
  /** Note next to required fields: «Obligatorio para cerrar» (consultation) or «Obligatorio». */
  requiredLabel: string;
  disabled?: boolean;
};

/**
 * The configurable sections of a form, rendered from its definition with the
 * shared UI components (one Card per section, «x de y registradas»).
 * Controls are controlled by the parent; nothing here talks to the server.
 */
export function DynamicFields({ definition, values, onChange, errors = {}, idPrefix, requiredLabel, disabled = false }: DynamicFieldsProps) {
  if (definition.sections.length === 0) return null;
  return (
    <div className={styles.sections}>
      {definition.sections.map((section) => {
        const answered = section.fields.filter((field) => !isEmptyUi(values[field.key])).length;
        const sectionErrors = section.fields.some((field) => (errors[fieldErrorKey(field.key)]?.length ?? 0) > 0);
        const titleId = `${idPrefix}-${section.key}-title`;
        return (
          <Card key={section.key} as="section" aria-labelledby={titleId}>
            <div className={styles.sectionHeader}>
              <h2 id={titleId} className={styles.sectionTitle}>
                {section.title}
              </h2>
              <p className={styles.count}>
                {answered} de {section.fields.length} registradas
                {sectionErrors ? " · revisar" : ""}
              </p>
              {section.description && <p className={styles.description}>{section.description}</p>}
            </div>
            <div className={styles.sectionBody}>
              {section.fields.map((field) => (
                <DynamicField
                  key={field.key}
                  field={field}
                  id={`${idPrefix}-${field.key}`}
                  value={values[field.key]}
                  onChange={(value) => onChange(field.key, value)}
                  errors={errors[fieldErrorKey(field.key)]}
                  requiredLabel={requiredLabel}
                  disabled={disabled}
                />
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

type FieldProps = {
  field: FieldDefinition;
  id: string;
  value: UiValue | undefined;
  onChange: (value: UiValue | undefined) => void;
  errors?: readonly string[];
  requiredLabel: string;
  disabled: boolean;
};

/** Help text plus the required note, for groups (ChoiceGroup has no requirement slot). */
function groupHint(field: FieldDefinition, requiredLabel: string) {
  const parts = [field.required ? requiredLabel : null, field.help ?? null].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function ClearButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <Button type="button" variant="text" size="sm" disabled={disabled} onClick={onClick} className={styles.clear}>
      Borrar respuesta
    </Button>
  );
}

function TextLike({ field, id, value, onChange, errors, requiredLabel, disabled }: FieldProps) {
  const text = typeof value === "string" ? value : "";
  const common = { label: field.label, hint: field.help, error: errors, requirement: field.required ? requiredLabel : undefined, id };

  if (field.type === FIELD_TYPE.LONG_TEXT) {
    return (
      <Field {...common}>
        <Textarea value={text} rows={3} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
      </Field>
    );
  }
  if (field.type === FIELD_TYPE.NUMBER) {
    return (
      <div className={styles.stack}>
        <Field {...common}>
          <Input
            value={text}
            inputMode="decimal"
            autoComplete="off"
            disabled={disabled}
            suffix={field.unit}
            suffixLabel={field.unit ? `en ${field.unit}` : undefined}
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
        {field.quickPicks && field.quickPicks.length > 0 && (
          <div className={styles.quickPicks} role="group" aria-label={`Valores rápidos para ${field.label}`}>
            {field.quickPicks.map((pick) => (
              <Button
                key={pick}
                type="button"
                variant="secondary"
                size="sm"
                aria-pressed={text.trim().replace(",", ".") === String(pick)}
                disabled={disabled}
                onClick={() => onChange(String(pick))}
              >
                {pick}
                {field.unit ? ` ${field.unit}` : ""}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (field.type === FIELD_TYPE.DATE) {
    return (
      <div className={styles.inline}>
        <Field {...common} className={styles.dateField}>
          <Input type="date" value={text} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
        </Field>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled}
          className={styles.today}
          onClick={() => onChange(new Date().toLocaleDateString("en-CA"))}
        >
          Hoy
        </Button>
      </div>
    );
  }
  return (
    <Field {...common}>
      <Input value={text} autoComplete="off" disabled={disabled} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function OtherInput({ id, value, onChange, disabled }: { id: string; value: string; onChange: (text: string) => void; disabled: boolean }) {
  return (
    <Field label="Especifique «Otro»" id={id}>
      <Input value={value} disabled={disabled} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function BooleanField({ field, id, value, onChange, errors, requiredLabel, disabled }: FieldProps) {
  const yes = value === true || (typeof value === "object" && value !== null && "value" in value);
  const no = value === false;
  const detail = typeof value === "object" && value !== null && "detail" in value ? value.detail : "";
  const setYes = () => onChange(field.detailWhenYes ? { value: true, detail } : true);
  return (
    <div className={styles.stack}>
      <ChoiceGroup legend={field.label} hint={groupHint(field, requiredLabel)} error={errors}>
        <Choice type="radio" appearance="chip" name={id} label="Sí" checked={yes} disabled={disabled} onChange={setYes} />
        <Choice type="radio" appearance="chip" name={id} label="No" checked={no} disabled={disabled} onChange={() => onChange(false)} />
      </ChoiceGroup>
      {yes && field.detailWhenYes && (
        <Field label={field.detailWhenYes.label} id={`${id}-detail`}>
          <Input value={detail} autoComplete="off" disabled={disabled} onChange={(event) => onChange({ value: true, detail: event.target.value })} />
        </Field>
      )}
      {(yes || no) && <ClearButton disabled={disabled} onClick={() => onChange(undefined)} />}
    </div>
  );
}

const OTHER = "__otro__";

function SelectField({ field, id, value, onChange, errors, requiredLabel, disabled }: FieldProps) {
  const isOther = typeof value === "object" && value !== null && "other" in value && !("selected" in value);
  const otherText = isOther ? (value as { other: string }).other : "";
  const selected = typeof value === "string" ? value : isOther ? OTHER : "";
  return (
    <div className={styles.stack}>
      <ChoiceGroup legend={field.label} hint={groupHint(field, requiredLabel)} error={errors}>
        {(field.options ?? []).map((option) => (
          <Choice
            key={option.key}
            type="radio"
            appearance="chip"
            name={id}
            label={option.label}
            checked={selected === option.key}
            disabled={disabled}
            onChange={() => onChange(option.key)}
          />
        ))}
        {field.allowOther && (
          <Choice type="radio" appearance="chip" name={id} label="Otro" checked={selected === OTHER} disabled={disabled} onChange={() => onChange({ other: otherText })} />
        )}
      </ChoiceGroup>
      {selected === OTHER && <OtherInput id={`${id}-other`} value={otherText} disabled={disabled} onChange={(text) => onChange({ other: text })} />}
      {selected !== "" && <ClearButton disabled={disabled} onClick={() => onChange(undefined)} />}
    </div>
  );
}

function MultiselectField({ field, id, value, onChange, errors, requiredLabel, disabled }: FieldProps) {
  const [filter, setFilter] = useState("");
  const filterId = useId();
  const options = field.options ?? [];
  const asObject = typeof value === "object" && value !== null && "selected" in value ? (value as { selected: string[]; other: string }) : null;
  const selected = Array.isArray(value) ? value : (asObject?.selected ?? []);
  const otherOn = asObject !== null;
  const otherText = asObject?.other ?? "";
  const exclusive = new Set(options.filter((option) => option.exclusive).map((option) => option.key));

  function emit(nextSelected: string[], nextOther: boolean, nextOtherText: string) {
    if (nextOther) onChange({ selected: nextSelected, other: nextOtherText });
    else onChange(nextSelected.length > 0 ? nextSelected : undefined);
  }

  function toggle(key: string) {
    if (selected.includes(key)) return emit(selected.filter((item) => item !== key), otherOn, otherText);
    // «No se realizó» clears the others; any other option clears it.
    if (exclusive.has(key)) return emit([key], false, "");
    return emit([...selected.filter((item) => !exclusive.has(item)), key], otherOn, otherText);
  }

  const query = filter.trim().toLocaleLowerCase("es");
  const visible = query ? options.filter((option) => option.label.toLocaleLowerCase("es").includes(query) || selected.includes(option.key)) : options;

  return (
    <div className={styles.stack}>
      {options.length > FILTER_OPTIONS_ABOVE && (
        <Field label={`Filtrar opciones de «${field.label}»`} id={filterId} className={styles.filter}>
          <Input type="search" value={filter} autoComplete="off" onChange={(event) => setFilter(event.target.value)} />
        </Field>
      )}
      <ChoiceGroup legend={field.label} hint={groupHint(field, requiredLabel)} error={errors}>
        {visible.map((option) => (
          <Choice
            key={option.key}
            type="checkbox"
            appearance="chip"
            name={`${id}-${option.key}`}
            label={option.label}
            checked={selected.includes(option.key)}
            disabled={disabled}
            onChange={() => toggle(option.key)}
          />
        ))}
        {field.allowOther && (
          <Choice
            type="checkbox"
            appearance="chip"
            name={`${id}-otro`}
            label="Otro"
            checked={otherOn}
            disabled={disabled}
            onChange={() => emit(selected.filter((item) => !exclusive.has(item)), !otherOn, otherText)}
          />
        )}
      </ChoiceGroup>
      {otherOn && <OtherInput id={`${id}-other`} value={otherText} disabled={disabled} onChange={(text) => emit(selected, true, text)} />}
    </div>
  );
}

function DynamicField(props: FieldProps) {
  switch (props.field.type) {
    case FIELD_TYPE.BOOLEAN:
      return <BooleanField {...props} />;
    case FIELD_TYPE.SELECT:
      return <SelectField {...props} />;
    case FIELD_TYPE.MULTISELECT:
      return <MultiselectField {...props} />;
    default:
      return <TextLike {...props} />;
  }
}
