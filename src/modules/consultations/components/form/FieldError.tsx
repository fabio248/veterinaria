import { FieldError as SharedFieldError } from "@/components/ui";

export type FieldErrorProps = {
  /** Referenced by the control's aria-describedby. */
  id: string;
  messages?: readonly string[];
};

/**
 * Inline validation message of one field (shared FieldError: icon + text). Not a live region:
 * the form-level FormStatus announces that there are errors, and each field's message is
 * read when the field gets focus.
 */
export function FieldError({ id, messages }: FieldErrorProps) {
  return <SharedFieldError id={id} errors={messages} />;
}
