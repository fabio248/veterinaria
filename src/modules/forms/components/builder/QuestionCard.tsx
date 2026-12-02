"use client";

import { useState, type KeyboardEvent } from "react";
import { Badge, Button, Card, Choice, Field, Icon, IconButton, Input, Select, Switch } from "@/components/ui";
import { CHOICE_TYPES, FIELD_TYPE, FIELD_TYPE_LABEL, FIELD_TYPES, type FieldType } from "../../constants";
import type { FieldDefinition } from "../../definition/schema";
import styles from "./builder.module.scss";

export type QuestionActions = {
  update: (key: string, patch: Partial<Omit<FieldDefinition, "key" | "type">>) => void;
  changeType: (key: string, type: FieldType) => void;
  duplicate: (key: string) => void;
  retire: (key: string) => void;
  move: (key: string, delta: -1 | 1) => void;
  addOptions: (key: string, labels: string[]) => void;
  renameOption: (key: string, optionKey: string, label: string) => void;
  removeOption: (key: string, optionKey: string) => void;
  moveOption: (key: string, optionKey: string, delta: -1 | 1) => void;
  setExclusive: (key: string, optionKey: string | null) => void;
};

/** Asks the builder to confirm an action in its Dialog (never window.confirm). */
export type AskConfirm = (request: { title: string; description: string; confirmLabel: string; onConfirm: () => void }) => void;

export type QuestionCardProps = {
  field: FieldDefinition;
  selected: boolean;
  onSelect: () => void;
  /** Published once: its type can only change through «Reemplazar». */
  published: boolean;
  /** Published option keys (labels editable; removing one keeps old answers). */
  fixedOptionKeys: readonly string[];
  requiredLabel: string;
  issues: string[];
  actions: QuestionActions;
  askConfirm: AskConfirm;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onDragStart: () => void;
  onDropBefore: () => void;
};

/**
 * One question, Google Forms style: collapsed it shows the question, its type
 * and whether it's required; selected (one click) it is edited in place.
 * Alt+↑ / Alt+↓ move it; it can also be dragged by its handle.
 */
export function QuestionCard({
  field,
  selected,
  onSelect,
  published,
  fixedOptionKeys,
  requiredLabel,
  issues,
  actions,
  askConfirm,
  canMoveUp,
  canMoveDown,
  onDragStart,
  onDropBefore,
}: QuestionCardProps) {
  const [pasteHint, setPasteHint] = useState(false);
  const id = `pregunta-${field.key}`;
  const isChoice = CHOICE_TYPES.has(field.type);

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!event.altKey) return;
    if (event.key === "ArrowUp" && canMoveUp) {
      event.preventDefault();
      actions.move(field.key, -1);
    } else if (event.key === "ArrowDown" && canMoveDown) {
      event.preventDefault();
      actions.move(field.key, 1);
    }
  }

  return (
    <Card
      as="article"
      padding="sm"
      className={styles.card}
      data-selected={selected || undefined}
      data-invalid={issues.length > 0 || undefined}
      aria-label={`Pregunta ${field.label}`}
      onKeyDown={onKeyDown}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.stopPropagation();
        onDropBefore();
      }}
    >
      <div className={styles.cardHead}>
        <span
          className={styles.handle}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", field.key);
            onDragStart();
          }}
          title="Arrastrar para mover"
          aria-hidden="true"
        >
          ⠿
        </span>
        {!selected ? (
          <button type="button" className={styles.cardSummary} onClick={onSelect} aria-expanded={false} aria-controls={id}>
            <span className={styles.cardLabel}>{field.label}</span>
            <span className={styles.cardMeta}>
              <Badge>{FIELD_TYPE_LABEL[field.type]}</Badge>
              {field.required ? <Badge tone="info">{requiredLabel}</Badge> : null}
            </span>
            <span className={styles.srOnly}>, editar</span>
          </button>
        ) : (
          <span className={styles.cardEditing}>Editando pregunta</span>
        )}
      </div>

      {issues.length > 0 && (
        <p className={styles.issue}>
          <Icon name="error" /> {issues.join(" ")}
        </p>
      )}

      {selected && (
        <div id={id} className={styles.cardBody}>
          <div className={styles.row}>
            <Field label="Pregunta" className={styles.grow}>
              {/* Google Forms behavior: a new or selected question is typed into at once. */}
              <Input value={field.label} autoFocus onChange={(event) => actions.update(field.key, { label: event.target.value })} />
            </Field>
            <Field label="Tipo de respuesta" className={styles.grow}>
              <Select
                value={field.type}
                onChange={(event) => {
                  const type = event.target.value as FieldType;
                  if (!published) return actions.changeType(field.key, type);
                  askConfirm({
                    title: "¿Reemplazar la pregunta?",
                    description:
                      "Esta pregunta ya se publicó. Cambiar el tipo la reemplaza por una nueva; las respuestas anteriores se conservan con la pregunta original.",
                    confirmLabel: "Reemplazar pregunta",
                    onConfirm: () => actions.changeType(field.key, type),
                  });
                }}
              >
                {FIELD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {FIELD_TYPE_LABEL[type]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Ayuda" optional>
            <Input value={field.help ?? ""} onChange={(event) => actions.update(field.key, { help: event.target.value })} />
          </Field>

          {field.type === FIELD_TYPE.NUMBER && (
            <div className={styles.row}>
              <Field label="Unidad" optional hint="kg, °C, lpm…" className={styles.grow}>
                <Input value={field.unit ?? ""} onChange={(event) => actions.update(field.key, { unit: event.target.value })} />
              </Field>
              <Field label="Accesos rápidos" optional hint="Separados por coma: 1, 2, 3" className={styles.grow}>
                <Input
                  defaultValue={(field.quickPicks ?? []).join(", ")}
                  onBlur={(event) => {
                    const picks = event.target.value
                      .split(/[,;\s]+/)
                      .map((value) => Number(value.replace(",", ".")))
                      .filter((value) => Number.isFinite(value));
                    actions.update(field.key, { quickPicks: picks.length > 0 ? picks.slice(0, 8) : undefined });
                  }}
                />
              </Field>
              <Choice
                type="checkbox"
                appearance="plain"
                label="Solo números enteros"
                checked={Boolean(field.integer)}
                onChange={(event) => actions.update(field.key, { integer: event.target.checked || undefined })}
              />
            </div>
          )}

          {field.type === FIELD_TYPE.BOOLEAN && (
            <Choice
              type="checkbox"
              appearance="plain"
              label="Pedir detalle si la respuesta es Sí"
              checked={Boolean(field.detailWhenYes)}
              onChange={(event) => actions.update(field.key, { detailWhenYes: event.target.checked ? { label: "Especifique" } : undefined })}
            />
          )}

          {isChoice && (
            <fieldset className={styles.options}>
              <legend className={styles.legend}>Opciones</legend>
              <ol className={styles.optionList}>
                {(field.options ?? []).map((option, index, options) => (
                  <li key={option.key} className={styles.optionRow}>
                    <span aria-hidden="true" className={styles.optionMark}>
                      {field.type === FIELD_TYPE.SELECT ? "◯" : "☐"}
                    </span>
                    <Field label={`Opción ${index + 1}`} hideLabel className={styles.grow}>
                      <Input
                        value={option.label}
                        onChange={(event) => actions.renameOption(field.key, option.key, event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            actions.addOptions(field.key, [`Opción ${options.length + 1}`]);
                          }
                        }}
                        onPaste={(event) => {
                          const lines = event.clipboardData
                            .getData("text")
                            .split(/\r?\n/)
                            .filter((line) => line.trim());
                          if (lines.length > 1) {
                            event.preventDefault();
                            actions.renameOption(field.key, option.key, lines[0].trim());
                            actions.addOptions(field.key, lines.slice(1));
                            setPasteHint(true);
                          }
                        }}
                      />
                    </Field>
                    {field.type === FIELD_TYPE.MULTISELECT && (
                      <Choice
                        type="checkbox"
                        appearance="plain"
                        label="Excluye las demás"
                        checked={Boolean(option.exclusive)}
                        onChange={(event) => actions.setExclusive(field.key, event.target.checked ? option.key : null)}
                      />
                    )}
                    <IconButton icon="arrow-up" label={`Subir ${option.label}`} size="sm" disabled={index === 0} onClick={() => actions.moveOption(field.key, option.key, -1)} />
                    <IconButton
                      icon="arrow-down"
                      label={`Bajar ${option.label}`}
                      size="sm"
                      disabled={index === options.length - 1}
                      onClick={() => actions.moveOption(field.key, option.key, 1)}
                    />
                    <IconButton icon="close" label={`Quitar opción ${option.label}`} size="sm" onClick={() => actions.removeOption(field.key, option.key)} />
                    {fixedOptionKeys.includes(option.key) && <span className={styles.srOnly}>(publicada: quitarla conserva las respuestas anteriores)</span>}
                  </li>
                ))}
              </ol>
              <div className={styles.row}>
                <Button type="button" variant="ghost" size="sm" iconStart="plus" onClick={() => actions.addOptions(field.key, [`Opción ${(field.options?.length ?? 0) + 1}`])}>
                  Agregar opción
                </Button>
                <Choice
                  type="checkbox"
                  appearance="plain"
                  label="Agregar «Otro»"
                  checked={Boolean(field.allowOther)}
                  onChange={(event) => actions.update(field.key, { allowOther: event.target.checked || undefined })}
                />
              </div>
              <p className={styles.meta}>
                {pasteHint ? "Se agregó una opción por línea. " : ""}Consejo: pega una lista (una opción por línea) para agregarlas todas.
              </p>
            </fieldset>
          )}

          <div className={styles.cardFooter}>
            <Switch appearance="plain" label={requiredLabel} checked={field.required} onChange={(checked) => actions.update(field.key, { required: checked })} />
            <div className={styles.footerActions}>
              <Button type="button" variant="ghost" size="sm" iconStart="arrow-up" onClick={() => actions.move(field.key, -1)} disabled={!canMoveUp}>
                Subir
              </Button>
              <Button type="button" variant="ghost" size="sm" iconStart="arrow-down" onClick={() => actions.move(field.key, 1)} disabled={!canMoveDown}>
                Bajar
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => actions.duplicate(field.key)}>
                Duplicar
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                iconStart="trash"
                onClick={() =>
                  askConfirm({
                    title: `¿Retirar «${field.label}»?`,
                    description: published
                      ? "Deja de aparecer en las consultas nuevas al publicar. Las respuestas anteriores se conservan."
                      : "Aún no se ha publicado: se quita del borrador.",
                    confirmLabel: "Retirar pregunta",
                    onConfirm: () => actions.retire(field.key),
                  })
                }
              >
                Retirar
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
