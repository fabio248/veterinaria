/**
 * Read models of the forms module. Pure types (safe for client components
 * through `import type`).
 */
import type { FormScope, FormVersionStatus } from "@/generated/prisma/enums";
import type { FormChange } from "./definition/changes";
import type { FieldDefinition, FormDefinitionV1 } from "./definition/schema";

/** A version of a form, ready to render or edit. */
export type FormVersionView = {
  id: string;
  formId: string;
  scope: FormScope;
  number: number;
  status: FormVersionStatus;
  version: number;
  definition: FormDefinitionV1;
  publishedAt: string | null;
  publishedBy: string | null;
  updatedAt: string;
};

/** A field that was published once and is no longer in the current form. */
export type RetiredField = {
  field: FieldDefinition;
  /** Number of the last version that had it. */
  lastVersion: number;
};

/** Everything the builder screen needs. */
export type BuilderState = {
  scope: FormScope;
  name: string;
  published: FormVersionView;
  draft: FormVersionView | null;
  /** Key → type of every key ever published (keys keep their type forever). */
  publishedKeyTypes: Record<string, string>;
  retired: RetiredField[];
  /** Open consultation drafts (they switch to the new version on their next save). */
  openDrafts: number;
};

/** Result of publishing. */
export type PublishResult = { published: FormVersionView; changes: FormChange[] };
