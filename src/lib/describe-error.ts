const PRISMA_ERROR_CODE = /^P\d{4}$/;

/**
 * The only facts about an unexpected error that may be logged: its class name
 * and, for Prisma errors, the error code (e.g. P2002). Never the message,
 * stack, `meta` or cause, which can contain SQL or submitted clinical values.
 */
export function describeUnexpectedError(error: unknown): { name: string; code?: string } {
  const name = error instanceof Error ? error.name : typeof error;
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && PRISMA_ERROR_CODE.test(code) ? { name, code } : { name };
}
