"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, CardHeader, Dialog, Field, Icon, InlineMessage, Input, SegmentedControl } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import { discardDraftAction, publishDraftAction, saveDraftAction, startDraftAction, type FormActionFailure } from "../../actions/form.actions";
import {
  addOptions,
  addSection,
  changeType,
  duplicateField,
  duplicateSection,
  findField,
  insertField,
  isPublishedKey,
  moveField,
  moveOption,
  moveSection,
  newField,
  placeField,
  publishedOptionKeys,
  removeOption,
  renameOption,
  replaceField,
  restoreField,
  retireField,
  retireSection,
  setExclusiveOption,
  updateField,
  updateSection,
  type BuilderContext,
} from "../../builder/builder-model";
import { BUILDER_AUTOSAVE_MS, FIELD_TYPE, REQUIRED_FIELDS_NUDGE, type FieldType } from "../../constants";
import { diffDefinitions, summarizeChanges } from "../../definition/changes";
import { allFields, formSchemaV1, type FieldDefinition, type FormDefinitionV1 } from "../../definition/schema";
import type { UiValues } from "../../definition/ui-values";
import type { BuilderState, FormVersionView } from "../../types";
import { DynamicFields } from "../DynamicFields";
import { FORM_SLUG } from "../../routes";
import styles from "./builder.module.scss";
import { PublishDialog } from "./PublishDialog";
import { QuestionCard, type AskConfirm, type QuestionActions } from "./QuestionCard";

type SaveStatus = { tone: "idle" | "pending" | "saving" | "saved" | "error" | "invalid"; message: string };

export type FormBuilderProps = {
  state: BuilderState;
  /** Fields that aren't configurable, shown as locked cards (labels only). */
  coreFields: string[];
  /** Number of the version just published (from `?publicada=`), so the confirmation survives the reload. */
  justPublished?: number | null;
};

const MAX_UNDO = 50;

/** Issues of the meta-schema, by path "sections.0.fields.2.label" → messages. */
function validate(definition: FormDefinitionV1): Record<string, string[]> {
  const result = formSchemaV1.safeParse(definition);
  if (result.success) return {};
  const issues: Record<string, string[]> = {};
  for (const issue of result.error.issues) (issues[issue.path.join(".")] ??= []).push(issue.message);
  return issues;
}

function fieldIssues(issues: Record<string, string[]>, sectionIndex: number, fieldIndex: number): string[] {
  const prefix = `sections.${sectionIndex}.fields.${fieldIndex}`;
  return Object.entries(issues)
    .filter(([path]) => path === prefix || path.startsWith(`${prefix}.`))
    .flatMap(([, messages]) => messages);
}

/**
 * The form builder (Google Forms style). The form is edited in place as a
 * column of question cards; every change is autosaved to the form's draft,
 * which is created on the first change. Nothing reaches vets until
 * «Publicar», which shows what changed first.
 */
export function FormBuilder({ state, coreFields, justPublished = null }: FormBuilderProps) {
  const router = useRouter();
  const published = state.published.definition;
  const ctx: BuilderContext = useMemo(
    () => ({ publishedKeyTypes: state.publishedKeyTypes, publishedOptionKeys: publishedOptionKeys(published) }),
    [state.publishedKeyTypes, published],
  );

  const [draft, setDraft] = useState<Pick<FormVersionView, "id" | "version" | "number"> | null>(state.draft);
  const [definition, setDefinition] = useState<FormDefinitionV1>(state.draft?.definition ?? published);
  const [saved, setSaved] = useState<string>(JSON.stringify(state.draft?.definition ?? published));
  const [undo, setUndo] = useState<FormDefinitionV1[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>(
    justPublished !== null && justPublished === state.published.number && !state.draft
      ? { tone: "saved", message: `Versión ${justPublished} publicada. Las consultas nuevas ya la usan.` }
      : { tone: "idle", message: state.draft ? "Borrador guardado." : "Sin cambios." },
  );
  const [conflict, setConflict] = useState<FormActionFailure | null>(null);
  const [preview, setPreview] = useState<null | "phone" | "tablet" | "desktop">(null);
  const [previewValues, setPreviewValues] = useState<UiValues>({});
  const [publishing, setPublishing] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [confirmRequest, setConfirmRequest] = useState<Parameters<AskConfirm>[0] | null>(null);
  const confirmCancel = useRef<HTMLButtonElement>(null);
  const askConfirm: AskConfirm = useCallback((request) => setConfirmRequest(request), []);
  const saving = useRef(false);
  const dragKey = useRef<string | null>(null);

  const issues = useMemo(() => validate(definition), [definition]);
  const valid = Object.keys(issues).length === 0;
  const serialized = JSON.stringify(definition);
  const pending = serialized !== saved;
  const changes = useMemo(() => diffDefinitions(published, definition), [published, definition]);
  const requiredCount = allFields(definition).filter((field) => field.required).length;
  const requiredLabel = state.scope === "CONSULTATION" ? "Necesaria para cerrar la consulta" : "Obligatoria";

  /** Applies an edit, keeping it undoable. */
  const apply = useCallback((next: FormDefinitionV1, message?: string) => {
    setDefinition((current) => {
      setUndo((stack) => [...stack.slice(-MAX_UNDO + 1), current]);
      return next;
    });
    if (message) setAnnounce(message);
  }, []);

  function undoLast() {
    const previous = undo.at(-1);
    if (!previous) return;
    setUndo((stack) => stack.slice(0, -1));
    setDefinition(previous);
    setAnnounce("Se deshizo el último cambio.");
  }

  // Ctrl+Z / Cmd+Z outside text fields.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        undoLast();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------------------------------------------------------------------------
  // Autosave
  // ---------------------------------------------------------------------------

  const save = useCallback(async () => {
    if (saving.current || conflict) return;
    const snapshot = definition;
    const body = JSON.stringify(snapshot);
    if (body === saved) return;
    saving.current = true;
    setStatus({ tone: "saving", message: "Guardando…" });
    try {
      let current = draft;
      if (!current) {
        const started = await startDraftAction(state.scope);
        if (!started.ok) throw started;
        current = { id: started.data.id, version: started.data.version, number: started.data.number };
      }
      const result = await saveDraftAction({ versionId: current.id, expectedVersion: current.version, definition: snapshot });
      if (!result.ok) throw result;
      setDraft({ id: result.data.id, version: result.data.version, number: result.data.number });
      setSaved(body);
      setStatus({ tone: "saved", message: "Borrador guardado. Los cambios llegan a las consultas al publicar." });
    } catch (error) {
      const failure = (error as FormActionFailure)?.ok === false ? (error as FormActionFailure) : null;
      if (failure && (failure.code === "STALE_VERSION" || failure.code === "NOT_A_DRAFT")) setConflict(failure);
      setStatus({ tone: "error", message: failure?.message ?? "No se pudo guardar. Revisa tu conexión; tus cambios siguen aquí." });
    } finally {
      saving.current = false;
    }
  }, [conflict, definition, draft, saved, state.scope]);

  useEffect(() => {
    if (!pending || !valid) return;
    const timer = setTimeout(save, BUILDER_AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [pending, valid, save, serialized]);

  // What the status line says: invalid / pending edits win over the last save result.
  const shown: SaveStatus =
    pending && !valid
      ? { tone: "invalid", message: "Hay preguntas por completar (marcadas abajo). Se guardará cuando estén completas." }
      : pending && status.tone !== "saving" && status.tone !== "error"
        ? { tone: "pending", message: "Cambios sin guardar…" }
        : status;

  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  // ---------------------------------------------------------------------------
  // Edits
  // ---------------------------------------------------------------------------

  function addQuestion(type: FieldType = FIELD_TYPE.SELECT) {
    let next = definition;
    let sectionKey: string;
    let after: string | null = null;
    const found = selected ? findField(next, selected) : null;
    if (found) {
      sectionKey = found.section.key;
      after = found.field.key;
    } else if (selected && next.sections.some((section) => section.key === selected)) {
      sectionKey = selected;
    } else if (next.sections.length > 0) {
      sectionKey = next.sections[next.sections.length - 1].key;
    } else {
      const created = addSection(next, ctx);
      next = created.definition;
      sectionKey = created.key;
    }
    const field = newField(next, ctx, type);
    apply(insertField(next, sectionKey, field, after), "Pregunta agregada.");
    setSelected(field.key);
  }

  function addNewSection() {
    const found = selected ? findField(definition, selected) : null;
    const after = found?.section.key ?? (selected && definition.sections.some((section) => section.key === selected) ? selected : null);
    const created = addSection(definition, ctx, after ?? definition.sections.at(-1)?.key);
    apply(created.definition, "Sección agregada.");
    setSelected(created.key);
  }

  const questionActions: QuestionActions = {
    update: (key, patch) => {
      const result = updateField(definition, ctx, key, patch);
      apply(result.definition);
      if (result.key !== key) setSelected(result.key);
    },
    changeType: (key, type) => {
      if (isPublishedKey(ctx, key)) {
        const result = replaceField(definition, ctx, key, type);
        apply(result.definition, "Pregunta reemplazada. Las respuestas anteriores se conservan.");
        setSelected(result.key);
      } else {
        apply(changeType(definition, ctx, key, type));
      }
    },
    duplicate: (key) => {
      const result = duplicateField(definition, ctx, key);
      apply(result.definition, "Pregunta duplicada.");
      setSelected(result.key);
    },
    retire: (key) => {
      apply(retireField(definition, key), "Pregunta retirada. Puedes deshacer o restaurarla.");
      setSelected(null);
    },
    move: (key, delta) => apply(moveField(definition, key, delta), delta < 0 ? "Pregunta movida hacia arriba." : "Pregunta movida hacia abajo."),
    addOptions: (key, labels) => apply(addOptions(definition, key, labels)),
    renameOption: (key, optionKey, label) => apply(renameOption(definition, ctx, key, optionKey, label)),
    removeOption: (key, optionKey) => apply(removeOption(definition, key, optionKey)),
    moveOption: (key, optionKey, delta) => apply(moveOption(definition, key, optionKey, delta)),
    setExclusive: (key, optionKey) => apply(setExclusiveOption(definition, key, optionKey)),
  };

  function restore(field: FieldDefinition) {
    const sectionKey = definition.sections.at(-1)?.key;
    let next = definition;
    let target = sectionKey;
    if (!target) {
      const created = addSection(next, ctx);
      next = created.definition;
      target = created.key;
    }
    apply(restoreField(next, field, target), `«${field.label}» restaurada.`);
    setSelected(field.key);
  }

  // Drag and drop (mouse / touch screens with DnD); Subir / Bajar and Alt+↑/↓ do the same.
  function onDrop(sectionKey: string, index: number) {
    const key = dragKey.current;
    dragKey.current = null;
    if (!key) return;
    apply(placeField(definition, key, sectionKey, index), "Pregunta movida.");
  }

  // ---------------------------------------------------------------------------
  // Publish / discard
  // ---------------------------------------------------------------------------

  async function publish() {
    if (!draft || pending) return;
    setPublishing(true);
    const result = await publishDraftAction({ versionId: draft.id, expectedVersion: draft.version }).catch(() => null);
    setPublishing(false);
    if (!result) {
      setStatus({ tone: "error", message: "No se pudo confirmar la publicación. Recarga la página para ver si se publicó." });
      return;
    }
    if (!result.ok) {
      if (result.code === "STALE_VERSION" || result.code === "NOT_A_DRAFT") setConflict(result);
      setStatus({ tone: "error", message: result.message });
      return;
    }
    // Reload the builder from the server; the URL carries the confirmation across the remount.
    setStatus({ tone: "saved", message: `Versión ${result.data.published.number} publicada.` });
    router.replace(`${ROUTES.admin.form(FORM_SLUG[state.scope])}?publicada=${result.data.published.number}`);
  }

  function discard() {
    if (!draft) {
      setDefinition(published);
      setUndo([]);
      return;
    }
    const current = draft;
    askConfirm({
      title: "¿Descartar los cambios sin publicar?",
      description: "Se pierde el borrador. El formulario publicado no cambia.",
      confirmLabel: "Descartar cambios",
      onConfirm: async () => {
        const result = await discardDraftAction({ versionId: current.id, expectedVersion: current.version }).catch(() => null);
        if (result && !result.ok) {
          setStatus({ tone: "error", message: result.message });
          return;
        }
        router.refresh();
      },
    });
  }

  const retiredHere = state.retired.filter((item) => !findField(definition, item.field.key));
  const removedSincePublished = allFields(published).filter((field) => !findField(definition, field.key));
  const retiredList = [
    ...removedSincePublished,
    ...retiredHere.map((item) => item.field).filter((field) => !removedSincePublished.some((removed) => removed.key === field.key)),
  ];
  const statusTone = shown.tone === "error" || shown.tone === "invalid" ? "warning" : shown.tone === "saved" ? "success" : "neutral";

  return (
    <div className={styles.builder}>
      <div className={styles.toolbar} role="toolbar" aria-label="Acciones del formulario">
        <div role="status" className={styles.status}>
          <InlineMessage tone={statusTone} icon={statusTone === "neutral" ? false : undefined}>
            {shown.message}
          </InlineMessage>
        </div>
        <div className={styles.toolbarActions}>
          <Button type="button" variant="ghost" size="sm" onClick={undoLast} disabled={undo.length === 0}>
            Deshacer
          </Button>
          <Button type="button" variant="secondary" size="sm" iconStart="eye" aria-pressed={preview !== null} onClick={() => setPreview(preview ? null : "tablet")}>
            {preview ? "Editar" : "Vista previa"}
          </Button>
          {(draft || pending) && (
            <Button type="button" variant="ghost" size="sm" onClick={discard}>
              Descartar cambios
            </Button>
          )}
          <PublishDialog
            disabled={!draft || pending || !valid || changes.length === 0 || conflict !== null}
            busy={publishing}
            changes={changes}
            summary={summarizeChanges(changes)}
            nextNumber={draft?.number ?? state.published.number + 1}
            openDrafts={state.scope === "CONSULTATION" ? state.openDrafts : null}
            onConfirm={publish}
          />
        </div>
      </div>

      {conflict && (
        <Alert
          tone="warning"
          role="alert"
          actions={
            <Button type="button" variant="secondary" size="sm" onClick={() => router.refresh()}>
              Recargar
            </Button>
          }
        >
          {conflict.message}
        </Alert>
      )}

      <p className={styles.meta}>
        Publicado: versión {state.published.number}
        {state.published.publishedAt ? ` · ${new Date(state.published.publishedAt).toLocaleDateString("es-SV")}` : ""}
        {state.published.publishedBy ? ` · ${state.published.publishedBy}` : " · sistema"}
        {draft ? ` · editando el borrador de la versión ${draft.number}` : ""}
      </p>

      {requiredCount > REQUIRED_FIELDS_NUDGE && (
        <Alert tone="info">
          {requiredCount} preguntas son obligatorias. Muchas preguntas obligatorias suelen llenarse con datos de relleno; deja obligatorias solo las esenciales.
        </Alert>
      )}

      {preview ? (
        <section aria-label="Vista previa" className={styles.previewWrap}>
          <SegmentedControl
            label="Ancho de la vista previa"
            value={preview}
            onChange={setPreview}
            options={[
              { value: "phone", label: "Teléfono" },
              { value: "tablet", label: "Tableta" },
              { value: "desktop", label: "Computadora" },
            ]}
          />
          <div className={styles.preview} data-size={preview}>
            <DynamicFields
              definition={definition}
              values={previewValues}
              onChange={(key, value) => setPreviewValues((current) => ({ ...current, [key]: value }))}
              idPrefix="vista-previa"
              requiredLabel={state.scope === "CONSULTATION" ? "Obligatorio para cerrar" : "Obligatorio"}
            />
          </div>
        </section>
      ) : (
        <div className={styles.column}>
          <Card as="section" variant="recessed" padding="sm" aria-labelledby="campos-sistema">
            <CardHeader size="sm" titleId="campos-sistema" title="Campos del sistema" />
            <p className={styles.meta}>
              <Icon name="lock" /> Siempre están en el formulario y no se editan aquí: {coreFields.join(", ")}.
            </p>
          </Card>

          {definition.sections.map((section, sectionIndex) => (
            <section
              key={section.key}
              className={styles.section}
              data-selected={selected === section.key || undefined}
              aria-label={`Sección ${section.title}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => onDrop(section.key, section.fields.length)}
            >
              <Card padding="sm" className={styles.sectionHeader} onFocus={() => setSelected(section.key)}>
                <Field label="Título de la sección" error={issues[`sections.${sectionIndex}.title`]}>
                  <Input value={section.title} onChange={(event) => apply(updateSection(definition, section.key, { title: event.target.value }))} />
                </Field>
                <Field label="Descripción" optional>
                  <Input
                    value={section.description ?? ""}
                    onChange={(event) => apply(updateSection(definition, section.key, { description: event.target.value }))}
                  />
                </Field>
                <div className={styles.sectionActions}>
                  <Button type="button" variant="ghost" size="sm" iconStart="arrow-up" onClick={() => apply(moveSection(definition, section.key, -1))} disabled={sectionIndex === 0}>
                    Subir sección
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    iconStart="arrow-down"
                    onClick={() => apply(moveSection(definition, section.key, 1))}
                    disabled={sectionIndex === definition.sections.length - 1}
                  >
                    Bajar sección
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const result = duplicateSection(definition, ctx, section.key);
                      apply(result.definition, "Sección duplicada.");
                    }}
                  >
                    Duplicar sección
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    iconStart="trash"
                    onClick={() =>
                      askConfirm({
                        title: `¿Retirar la sección «${section.title}»?`,
                        description:
                          section.fields.length > 0
                            ? `Sus ${section.fields.length} preguntas dejan de aparecer al publicar. Las respuestas anteriores se conservan.`
                            : "La sección no tiene preguntas.",
                        confirmLabel: "Retirar sección",
                        onConfirm: () => apply(retireSection(definition, section.key), "Sección retirada."),
                      })
                    }
                  >
                    Retirar sección
                  </Button>
                </div>
              </Card>

              {section.fields.length === 0 && <p className={styles.meta}>Sin preguntas. Usa «Agregar pregunta».</p>}

              {section.fields.map((field, fieldIndex) => (
                <QuestionCard
                  key={field.key}
                  field={field}
                  selected={selected === field.key}
                  onSelect={() => setSelected(field.key)}
                  published={isPublishedKey(ctx, field.key)}
                  fixedOptionKeys={ctx.publishedOptionKeys[field.key] ?? []}
                  requiredLabel={requiredLabel}
                  issues={fieldIssues(issues, sectionIndex, fieldIndex)}
                  actions={questionActions}
                  askConfirm={askConfirm}
                  canMoveUp={sectionIndex > 0 || fieldIndex > 0}
                  canMoveDown={sectionIndex < definition.sections.length - 1 || fieldIndex < section.fields.length - 1}
                  onDragStart={() => (dragKey.current = field.key)}
                  onDropBefore={() => onDrop(section.key, fieldIndex)}
                />
              ))}
            </section>
          ))}

          <div className={styles.addBar} role="group" aria-label="Agregar">
            <Button type="button" variant="primary" iconStart="plus" onClick={() => addQuestion()}>
              Agregar pregunta
            </Button>
            <Button type="button" variant="secondary" iconStart="plus" onClick={addNewSection}>
              Agregar sección
            </Button>
          </div>

          {retiredList.length > 0 && (
            <Card variant="recessed" padding="sm">
              <details className={styles.retired}>
                <summary>Preguntas retiradas ({retiredList.length})</summary>
                <p className={styles.meta}>Ya no aparecen en las consultas nuevas. Las respuestas anteriores se conservan y se siguen mostrando.</p>
                <ul className={styles.retiredList}>
                  {retiredList.map((field) => (
                    <li key={field.key}>
                      <span>{field.label}</span>
                      <Button type="button" variant="ghost" size="sm" onClick={() => restore(field)}>
                        Restaurar «{field.label}»
                      </Button>
                    </li>
                  ))}
                </ul>
              </details>
            </Card>
          )}
        </div>
      )}

      <p className={styles.srOnly} aria-live="polite">
        {announce}
      </p>

      <Dialog
        open={confirmRequest !== null}
        onClose={() => setConfirmRequest(null)}
        title={confirmRequest?.title ?? ""}
        description={confirmRequest?.description}
        initialFocusRef={confirmCancel}
        actions={
          <>
            <Button ref={confirmCancel} type="button" variant="secondary" onClick={() => setConfirmRequest(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                const request = confirmRequest;
                setConfirmRequest(null);
                request?.onConfirm();
              }}
            >
              {confirmRequest?.confirmLabel ?? "Confirmar"}
            </Button>
          </>
        }
      />
    </div>
  );
}
