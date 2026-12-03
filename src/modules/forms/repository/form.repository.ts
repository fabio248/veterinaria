import "server-only";
import type { FormScope } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import type { AuditTx } from "@/lib/audit/types";
import { prisma } from "@/lib/prisma";

/**
 * Prisma access for the forms module. No authorization here: the service
 * checks permissions first. Writes of audited models go through
 * src/lib/audit; the `tx` methods run inside runAudited.
 */
export const formVersionSelect = {
  id: true,
  formId: true,
  number: true,
  status: true,
  version: true,
  definition: true,
  publishedAt: true,
  updatedAt: true,
  deletedAt: true,
  publishedBy: { select: { name: true } },
  form: { select: { scope: true, name: true } },
} satisfies Prisma.FormVersionSelect;

export type FormVersionRow = Prisma.FormVersionGetPayload<{ select: typeof formVersionSelect }>;

type Client = Prisma.TransactionClient | typeof prisma;

export const formRepository = {
  findForm(scope: FormScope, client: Client = prisma) {
    return client.formDefinition.findUnique({ where: { scope }, select: { id: true, name: true, scope: true } });
  },

  /** The current published version (highest number). */
  findLatestPublished(scope: FormScope, client: Client = prisma): Promise<FormVersionRow | null> {
    return client.formVersion.findFirst({
      where: { form: { scope }, status: "PUBLISHED" },
      orderBy: { number: "desc" },
      select: formVersionSelect,
    });
  },

  /** The open (not discarded) draft of a form, if any. */
  findOpenDraft(scope: FormScope, client: Client = prisma): Promise<FormVersionRow | null> {
    return client.formVersion.findFirst({
      where: { form: { scope }, status: "DRAFT", deletedAt: null },
      select: formVersionSelect,
    });
  },

  findVersion(id: string, client: Client = prisma): Promise<FormVersionRow | null> {
    return client.formVersion.findUnique({ where: { id }, select: formVersionSelect });
  },

  findVersions(ids: string[], client: Client = prisma): Promise<FormVersionRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return client.formVersion.findMany({ where: { id: { in: ids } }, select: formVersionSelect });
  },

  /** Every published version of a form, newest first (to find retired fields' last definition). */
  listPublished(scope: FormScope, client: Client = prisma): Promise<FormVersionRow[]> {
    return client.formVersion.findMany({
      where: { form: { scope }, status: "PUBLISHED" },
      orderBy: { number: "desc" },
      select: formVersionSelect,
    });
  },

  /** Every published version of every form (bitácora labels). Few rows: one per publish. */
  listAllPublished(client: Client = prisma): Promise<FormVersionRow[]> {
    return client.formVersion.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ formId: "asc" }, { number: "desc" }],
      select: formVersionSelect,
    });
  },

  /** Every audit row of these records (to replay which form version was in effect, see audit/captured-versions). */
  auditHistory(entityType: string, entityIds: string[], client: Client = prisma) {
    if (entityIds.length === 0) return Promise.resolve([]);
    return client.auditLog.findMany({
      where: { entityType, entityId: { in: entityIds } },
      select: { id: true, entityId: true, createdAt: true, changes: true },
    });
  },

  listVersionNames(client: Client = prisma) {
    return client.formVersion.findMany({ select: { id: true, number: true, form: { select: { name: true } } } });
  },

  async nextNumber(tx: AuditTx, formId: string): Promise<number> {
    const result = await tx.formVersion.aggregate({ where: { formId }, _max: { number: true } });
    return (result._max.number ?? 0) + 1;
  },

  fieldKeyTypes(formId: string, client: Client = prisma) {
    return client.formFieldKey.findMany({ where: { formId }, select: { key: true, type: true } });
  },

  /** Insert-only registry; existing keys are skipped (their type was checked before). */
  registerFieldKeys(tx: AuditTx, formId: string, fields: { key: string; type: string }[]) {
    if (fields.length === 0) return Promise.resolve({ count: 0 });
    return tx.formFieldKey.createMany({
      data: fields.map((field) => ({ formId, key: field.key, type: field.type })),
      skipDuplicates: true,
    });
  },

  /** Serializes publishes of one form (and the draft creation): row lock on the form. */
  async lockForm(tx: AuditTx, formId: string) {
    await tx.$queryRaw`SELECT 1 FROM "form_definitions" WHERE "id" = ${formId} FOR UPDATE`;
  },

  countOpenConsultationDrafts(): Promise<number> {
    return prisma.consultation.count({ where: { status: "DRAFT", deletedAt: null } });
  },
};
