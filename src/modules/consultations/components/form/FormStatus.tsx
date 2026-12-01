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
  /** Extra content inside the message, e.g. "Cargar versión actual" buttons. */
  children?: ReactNode;
};

/**
 * Form-level message (saving, saved, conflict, error), announced exactly once: the shared
 * LiveAlert keeps a polite status region and puts errors in a sibling role="alert".
 */
export function FormStatus({ status, children }: FormStatusProps) {
  return <LiveAlert alert={status} actions={status ? children : undefined} />;
}
