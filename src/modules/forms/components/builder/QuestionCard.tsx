"use client";

import { useState, type KeyboardEvent } from "react";
import { CHOICE_TYPES, FIELD_TYPE, FIELD_TYPE_ICON, FIELD_TYPE_LABEL, FIELD_TYPES, type FieldType } from "../../constants";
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
    <article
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
            <span className={styles.cardType}>
              <span aria-hidden="true">{FIELD_TYPE_ICON[field.type]}</span> {FIELD_TYPE_LABEL[field.type]}
              {field.required ? ` · ${requiredLabel}` : ""}
            </span>
            <span className={styles.srOnly}>, editar</span>
          </button>
        ) : (
          <span className={styles.cardEditing}>Editando pregunta</span>
        )}
      </div>

      {issues.length > 0 && (
        <p className={styles.error}>
          <span aria-hidden="true">⚠</span> {issues.join(" ")}
        </p>
      )}

      {selected && (
        <div id={id} className={styles.cardBody}>
          <div className={styles.row}>
            <label className={styles.inputLabel}>
              Pregunta
              <input
                className={styles.titleInput}
                value={field.label}
                // Google Forms behavior: a new or selected question is typed into at once.
                autoFocus
                onChange={(event) => actions.update(field.key, { label: event.target.value })}
              />
            </label>
            <label className={styles.inputLabel}>
              Tipo de respuesta
              <select
                className={styles.input}
                value={field.type}
                onChange={(event) => {
                  const type = event.target.value as FieldType;
                  if (
                    published &&
                    !window.confirm(
                      "Esta pregunta ya se publicó. Cambiar el tipo la reemplaza por una nueva: las respuestas anteriores se conservan con la pregunta original. ¿Continuar?",
                    )
                  ) {
                    return;
                  }
                  actions.changeType(field.key, type);
                }}
              >
                {FIELD_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {FIELD_TYPE_ICON[type]} {FIELD_TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className={styles.inputLabel}>
            Ayuda (opcional)
            <input className={styles.input} value={field.help ?? ""} onChange={(event) => actions.update(field.key, { help: event.target.value })} />
          </label>

          {field.type === FIELD_TYPE.NUMBER && (
            <div className={styles.row}>
              <label className={styles.inputLabel}>
                Unidad (opcional)
                <input className={styles.input} value={field.unit ?? ""} placeholder="kg, °C, lpm…" onChange={(event) => actions.update(field.key, { unit: event.target.value })} />
              </label>
              <label className={styles.inputLabel}>
                Accesos rápidos (opcional)
                <input
                  className={styles.input}
                  defaultValue={(field.quickPicks ?? []).join(", ")}
                  placeholder="1, 2, 3"
                  onBlur={(event) => {
                    const picks = event.target.value
                      .split(/[,;\s]+/)
                      .map((value) => Number(value.replace(",", ".")))
                      .filter((value) => Number.isFinite(value));
                    actions.update(field.key, { quickPicks: picks.length > 0 ? picks.slice(0, 8) : undefined });
                  }}
                />
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked={Boolean(field.integer)} onChange={(event) => actions.update(field.key, { integer: event.target.checked || undefined })} />
                Solo números enteros
              </label>
            </div>
          )}

          {field.type === FIELD_TYPE.BOOLEAN && (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={Boolean(field.detailWhenYes)}
                onChange={(event) => actions.update(field.key, { detailWhenYes: event.target.checked ? { label: "Especifique" } : undefined })}
              />
              Pedir detalle si la respuesta es Sí
            </label>
          )}

          {isChoice && (
            <fieldset className={styles.options}>
              <legend className={styles.inputLabelText}>Opciones</legend>
              <ol className={styles.optionList}>
                {(field.options ?? []).map((option, index, options) => (
                  <li key={option.key} className={styles.optionRow}>
                    <span aria-hidden="true" className={styles.optionMark}>
                      {field.type === FIELD_TYPE.SELECT ? "◯" : "☐"}
                    </span>
                    <input
                      className={styles.input}
                      aria-label={`Opción ${index + 1}`}
                      value={option.label}
                      onChange={(event) => actions.renameOption(field.key, option.key, event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          actions.addOptions(field.key, [`Opción ${options.length + 1}`]);
                        }
                      }}
                      onPaste={(event) => {
                        const text = event.clipboardData.getData("text");
                        const lines = text.split(/\r?\n/).filter((line) => line.trim());
                        if (lines.length > 1) {
                          event.preventDefault();
                          actions.renameOption(field.key, option.key, lines[0].trim());
                          actions.addOptions(field.key, lines.slice(1));
                          setPasteHint(true);
                        }
                      }}
                    />
                    {field.type === FIELD_TYPE.MULTISELECT && (
                      <label className={styles.check}>
                        <input
                          type="checkbox"
                          checked={Boolean(option.exclusive)}
                          onChange={(event) => actions.setExclusive(field.key, event.target.checked ? option.key : null)}
                        />
                        Excluye las demás
                      </label>
                    )}
                    <button type="button" className={styles.iconButton} onClick={() => actions.moveOption(field.key, option.key, -1)} disabled={index === 0} aria-label={`Subir ${option.label}`}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className={styles.iconButton}
                      onClick={() => actions.moveOption(field.key, option.key, 1)}
                      disabled={index === options.length - 1}
                      aria-label={`Bajar ${option.label}`}
                    >
                      ↓
                    </button>
                    <button type="button" className={styles.iconButton} onClick={() => actions.removeOption(field.key, option.key)} aria-label={`Quitar opción ${option.label}`}>
                      ✕
                    </button>
                    {fixedOptionKeys.includes(option.key) && <span className={styles.srOnly}>(publicada: quitarla conserva las respuestas anteriores)</span>}
                  </li>
                ))}
              </ol>
              <div className={styles.row}>
                <button type="button" className={styles.ghost} onClick={() => actions.addOptions(field.key, [`Opción ${(field.options?.length ?? 0) + 1}`])}>
                  Agregar opción
                </button>
                <label className={styles.check}>
                  <input type="checkbox" checked={Boolean(field.allowOther)} onChange={(event) => actions.update(field.key, { allowOther: event.target.checked || undefined })} />
                  Agregar «Otro»
                </label>
              </div>
              <p className={styles.meta}>
                {pasteHint ? "Se agregó una opción por línea. " : ""}Consejo: pega una lista (una opción por línea) para agregarlas todas.
              </p>
            </fieldset>
          )}

          <div className={styles.cardFooter}>
            <label className={styles.switch}>
              <input type="checkbox" role="switch" checked={field.required} onChange={(event) => actions.update(field.key, { required: event.target.checked })} />
              {requiredLabel}
            </label>
            <div className={styles.footerActions}>
              <button type="button" className={styles.ghost} onClick={() => actions.move(field.key, -1)} disabled={!canMoveUp}>
                Subir
              </button>
              <button type="button" className={styles.ghost} onClick={() => actions.move(field.key, 1)} disabled={!canMoveDown}>
                Bajar
              </button>
              <button type="button" className={styles.ghost} onClick={() => actions.duplicate(field.key)}>
                Duplicar
              </button>
              <button
                type="button"
                className={styles.ghost}
                onClick={() => {
                  const message = published
                    ? `¿Retirar «${field.label}»? Deja de aparecer en las consultas nuevas al publicar; las respuestas anteriores se conservan.`
                    : `¿Quitar «${field.label}»? Aún no se ha publicado.`;
                  if (window.confirm(message)) actions.retire(field.key);
                }}
              >
                <span aria-hidden="true">🗑</span> Retirar
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
