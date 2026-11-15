import type { PermissionKey } from "@/lib/auth/types";

/**
 * Permissions checked by the consultation services. Always reference these,
 * never the permission strings.
 *
 * `read` gives access to full consultations, including SOAP notes, diagnosis
 * and plan. `patients:read` alone does not authorize it.
 */
export const CONSULTATION_PERMISSIONS = {
  read: "consultations:read",
  write: "consultations:write",
} as const satisfies Record<string, PermissionKey>;

/**
 * The patient header of the clinical screens (name, species, active state) is
 * general patient data, not clinical content, so it is read with the patients
 * module's permission. Clinical content always requires
 * CONSULTATION_PERMISSIONS.read on top of this.
 */
export const PATIENT_HEADER_PERMISSION = "patients:read" as const satisfies PermissionKey;

/** History page size. `max` is a technical cap, not a clinical rule. */
export const CONSULTATION_PAGE_SIZE = { default: 20, max: 50 } as const;

/** Characters of chief complaint / diagnosis shown in a history row. */
export const CONSULTATION_PREVIEW_LENGTH = 160;

/** Schema version of the JSON sections (physicalExam, extraData). Set by the service. */
export const CLINICAL_DATA_VERSION = 1;

/** Per-system state in the physical exam. The list of systems is open (not a fixed catalog). */
export const PHYSICAL_EXAM_STATUS = {
  NORMAL: "normal",
  ABNORMAL: "abnormal",
  NOT_EVALUATED: "not_evaluated",
} as const;
export type PhysicalExamStatus = (typeof PHYSICAL_EXAM_STATUS)[keyof typeof PHYSICAL_EXAM_STATUS];

/** Free-text clinical fields, all nullable. */
export const CONSULTATION_TEXT_FIELDS = ["chiefComplaint", "subjective", "objective", "diagnosis", "plan"] as const;
export type ConsultationTextField = (typeof CONSULTATION_TEXT_FIELDS)[number];

/** Vital signs, all nullable and optional (never required to close). */
export const CONSULTATION_VITAL_FIELDS = [
  "weightKg",
  "temperatureC",
  "heartRateBpm",
  "respiratoryRateRpm",
  "capillaryRefillSec",
] as const;
export type ConsultationVitalField = (typeof CONSULTATION_VITAL_FIELDS)[number];

/** Fields that must be non-blank, after merging draft + changes, to close (provisional rule). */
export const CLOSING_REQUIRED_FIELDS = ["chiefComplaint", "diagnosis", "plan"] as const satisfies readonly ConsultationTextField[];
export type ClosingRequiredField = (typeof CLOSING_REQUIRED_FIELDS)[number];

/**
 * Technical size limits. They protect the server and database from
 * oversized payloads; they are generous enough never to reject a real record
 * and are NOT clinical ranges.
 */
export const CONSULTATION_LIMITS = {
  /** Characters in the chief complaint. */
  shortText: 2_000,
  /** Characters in each SOAP free-text field and in physical exam notes. */
  longText: 50_000,
  /** Largest value the INTEGER columns (heart / respiratory rate) can hold. */
  int4Max: 2_147_483_647,
  /** Body systems in one physical exam. */
  physicalExamSystems: 100,
  /** Characters in a physical exam system key. */
  physicalExamKey: 64,
  /** Serialized size of extraData, in characters. */
  extraDataChars: 64_000,
  /** Nesting levels in extraData (the top-level object is level 0). */
  extraDataDepth: 32,
  /** Values visited while validating extraData (objects, arrays and scalars). */
  extraDataNodes: 10_000,
} as const;
