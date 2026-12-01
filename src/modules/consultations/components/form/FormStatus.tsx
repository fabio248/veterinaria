import type { ReactNode } from "react";
import { LiveAlert } from "@/components/ui";

export type FormStatusTone = "info" | "success" | "warning" | "error";

export type FormStatusMessage = {
  tone: FormStatusTone;
  message: string;
  title?: string;
};

export type FormStatusProps = {
  status: FormStatusMessage | null;
  /** Text under the message, e.g. a warning about what an action will do. */
  details?: ReactNode;
  /** Buttons or links of the message, e.g. "Cargar versión actual". */
  children?: ReactNode;
};

/**
 * Form-level message (saving, saved, conflict, error), announced exactly once: the shared
 * LiveAlert keeps a polite status region and puts errors in a sibling role="alert".
 */
export function FormStatus({ status, details, children }: FormStatusProps) {
  return <LiveAlert alert={status} details={status ? details : undefined} actions={status ? children : undefined} />;
}
