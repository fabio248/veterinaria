"use client";

import { ClinicalErrorState } from "@/modules/consultations/components/clinical/ClinicalErrorState";

/**
 * Error boundary of the clinical screens, for render failures the loaders
 * didn't turn into a state. Shows a generic message only; the digest lets
 * staff match the server log without exposing details.
 */
export default function ClinicalError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ClinicalErrorState error={error} retry={retry} />;
}
