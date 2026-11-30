"use client";

import { useId, useState } from "react";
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
  /** Text next to required fields: «Necesario para cerrar» (consultation) or «Obligatorio». */
  requiredLabel: string;
  disabled?: boolean;
};

/**
 * The configurable sections of a form, rendered from its definition. Each
 * section is a native <details> (keyboard and screen readers work as usual)
 * with an «x de y registradas» count. Controls are controlled by the parent's
 * state; nothing here talks to the server.
 */
export function DynamicFields({ definition, values, onChange, errors = {}, idPrefix, requiredLabel, disabled = false }: DynamicFieldsProps) {
  if (definition.sections.length === 0) return null;
  return (
    <div className={styles.sections}>
      {definition.sections.map((section) => {
        const answered = section.fields.filter((field) => !isEmptyUi(values[field.key])).length;
        const sectionErrors = section.fields.some((field) => (errors[fieldErrorKey(field.key)]?.length ?? 0) > 0);
        return (
          <details key={section.key} className={styles.section} open>
            <summary className={styles.summary}>
              <h2 className={styles.sectionTitle}>{section.title}</h2>
              <span className={styles.count}>
                {answered} de {section.fields.length} registradas
                {sectionErrors ? " · revisar" : ""}
              </span>
            </summary>
            <div className={styles.sectionBody}>
              {section.description && <p className={styles.description}>{section.description}</p>}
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
          </details>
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

function describedBy(...ids: (string | false | undefined)[]) {
  const present = ids.filter(Boolean);
  return present.length > 0 ? present.join(" ") : undefined;
}

function ErrorText({ id, errors }: { id: string; errors?: readonly string[] }) {
  if (!errors || errors.length === 0) return null;
  return (
    <p id={id} className={styles.error}>
      <span aria-hidden="true">⚠</span>
      <span>{errors.join(" ")}</span>
    </p>
  );
}

/** Label row + help + error, around a control that is labelled by `id`. */
function TextLike({ field, id, value, onChange, errors, requiredLabel, disabled }: FieldProps) {
  const invalid = Boolean(errors?.length);
  const text = typeof value === "string" ? value : "";
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const requirementId = `${id}-req`;
  const common = {
    id,
    name: id,
    className: styles.control,
    value: text,
    disabled,
    "aria-invalid": invalid || undefined,
    "aria-describedby": describedBy(field.required && requirementId, field.help && helpId, invalid && errorId),
  };

  let control;
  if (field.type === FIELD_TYPE.LONG_TEXT) {
    control = <textarea {...common} rows={3} onChange={(event) => onChange(event.target.value)} />;
  } else if (field.type === FIELD_TYPE.NUMBER) {
    control = (
      <div className={styles.inline}>
        <div className={styles.withUnit}>
          <input {...common} type="text" inputMode="decimal" autoComplete="off" onChange={(event) => onChange(event.target.value)} />
          {field.unit && (
            <span className={styles.unit} aria-hidden="true">
              {field.unit}
            </span>
          )}
        </div>
        {field.quickPicks?.map((pick) => (
          <button
            key={pick}
            type="button"
            className={styles.quick}
            aria-pressed={text.trim().replace(",", ".") === String(pick)}
            disabled={disabled}
            onClick={() => onChange(String(pick))}
          >
            {pick}
            {field.unit ? ` ${field.unit}` : ""}
          </button>
        ))}
      </div>
    );
  } else if (field.type === FIELD_TYPE.DATE) {
    control = (
      <div className={styles.inline}>
        <input {...common} type="date" className={`${styles.control} ${styles.dateControl}`} onChange={(event) => onChange(event.target.value)} />
        <button type="button" className={styles.quick} disabled={disabled} onClick={() => onChange(new Date().toLocaleDateString("en-CA"))}>
          Hoy
        </button>
      </div>
    );
  } else {
    control = <input {...common} type="text" autoComplete="off" onChange={(event) => onChange(event.target.value)} />;
  }

  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={id} className={styles.label}>
          {field.label}
          {field.type === FIELD_TYPE.NUMBER && field.unit ? <span className={styles.srOnly}> ({field.unit})</span> : null}
        </label>
        {field.required && (
          <span id={requirementId} className={styles.requirement}>
            {requiredLabel}
          </span>
        )}
      </div>
      {field.help && (
        <p id={helpId} className={styles.help}>
          {field.help}
        </p>
      )}
      {control}
      <ErrorText id={errorId} errors={errors} />
    </div>
  );
}

function ChoiceShell({
  field,
  id,
  errors,
  requiredLabel,
  children,
}: Pick<FieldProps, "field" | "id" | "errors" | "requiredLabel"> & { children: React.ReactNode }) {
  const invalid = Boolean(errors?.length);
  return (
    <fieldset
      className={styles.field}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy(field.help && `${id}-help`, invalid && `${id}-error`)}
    >
      <legend className={styles.labelRow}>
        <span className={styles.label}>{field.label}</span>
        {field.required && <span className={styles.requirement}>{requiredLabel}</span>}
      </legend>
      {field.help && (
        <p id={`${id}-help`} className={styles.help}>
          {field.help}
        </p>
      )}
      {children}
      <ErrorText id={`${id}-error`} errors={errors} />
    </fieldset>
  );
}

function OtherInput({ id, value, onChange, disabled }: { id: string; value: string; onChange: (text: string) => void; disabled: boolean }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.help}>
        Especifique «Otro»
      </label>
      <input id={id} className={styles.control} type="text" value={value} disabled={disabled} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function BooleanField(props: FieldProps) {
  const { field, id, value, onChange, disabled } = props;
  const yes = value === true || (typeof value === "object" && value !== null && "value" in value);
  const no = value === false;
  const detail = typeof value === "object" && value !== null && "detail" in value ? value.detail : "";
  const setYes = () => onChange(field.detailWhenYes ? { value: true, detail } : true);
  return (
    <ChoiceShell {...props}>
      <div className={styles.options}>
        <label className={styles.option}>
          <input type="radio" name={id} checked={yes} disabled={disabled} onChange={setYes} />
          Sí
        </label>
        <label className={styles.option}>
          <input type="radio" name={id} checked={no} disabled={disabled} onChange={() => onChange(false)} />
          No
        </label>
      </div>
      {yes && field.detailWhenYes && (
        <div className={styles.field}>
          <label htmlFor={`${id}-detail`} className={styles.label}>
            {field.detailWhenYes.label}
          </label>
          <input
            id={`${id}-detail`}
            className={styles.control}
            type="text"
            autoComplete="off"
            value={detail}
            disabled={disabled}
            onChange={(event) => onChange({ value: true, detail: event.target.value })}
          />
        </div>
      )}
      {(yes || no) && (
        <button type="button" className={styles.clear} disabled={disabled} onClick={() => onChange(undefined)}>
          Borrar respuesta
        </button>
      )}
    </ChoiceShell>
  );
}

const OTHER = "__otro__";

function SelectField(props: FieldProps) {
  const { field, id, value, onChange, disabled } = props;
  const isOther = typeof value === "object" && value !== null && "other" in value && !("selected" in value);
  const otherText = isOther ? (value as { other: string }).other : "";
  const selected = typeof value === "string" ? value : isOther ? OTHER : "";
  const options = field.options ?? [];
  return (
    <ChoiceShell {...props}>
      <div className={styles.options}>
        {options.map((option) => (
          <label key={option.key} className={styles.option}>
            <input type="radio" name={id} checked={selected === option.key} disabled={disabled} onChange={() => onChange(option.key)} />
            {option.label}
          </label>
        ))}
        {field.allowOther && (
          <label className={styles.option}>
            <input type="radio" name={id} checked={selected === OTHER} disabled={disabled} onChange={() => onChange({ other: otherText })} />
            Otro
          </label>
        )}
      </div>
      {selected === OTHER && <OtherInput id={`${id}-other`} value={otherText} disabled={disabled} onChange={(text) => onChange({ other: text })} />}
      {selected !== "" && (
        <button type="button" className={styles.clear} disabled={disabled} onClick={() => onChange(undefined)}>
          Borrar respuesta
        </button>
      )}
    </ChoiceShell>
  );
}

function MultiselectField(props: FieldProps) {
  const { field, id, value, onChange, disabled } = props;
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
    <ChoiceShell {...props}>
      {options.length > FILTER_OPTIONS_ABOVE && (
        <div className={`${styles.field} ${styles.filter}`}>
          <label htmlFor={filterId} className={styles.help}>
            Filtrar opciones
          </label>
          <input id={filterId} className={styles.control} type="search" value={filter} onChange={(event) => setFilter(event.target.value)} autoComplete="off" />
        </div>
      )}
      <div className={styles.options}>
        {visible.map((option) => (
          <label key={option.key} className={styles.option}>
            <input type="checkbox" name={`${id}-${option.key}`} checked={selected.includes(option.key)} disabled={disabled} onChange={() => toggle(option.key)} />
            {option.label}
          </label>
        ))}
        {field.allowOther && (
          <label className={styles.option}>
            <input
              type="checkbox"
              name={`${id}-otro`}
              checked={otherOn}
              disabled={disabled}
              onChange={() => emit(selected.filter((item) => !exclusive.has(item)), !otherOn, otherText)}
            />
            Otro
          </label>
        )}
      </div>
      {otherOn && <OtherInput id={`${id}-other`} value={otherText} disabled={disabled} onChange={(text) => emit(selected, true, text)} />}
    </ChoiceShell>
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
