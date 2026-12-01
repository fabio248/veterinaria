import { LiveAlert } from "@/components/ui";
import type { UserFormState } from "@/lib/users/types";

export type FormStatusProps = { state: UserFormState };

/** Form-level error or success message of the user forms, announced once (LiveAlert). */
export function FormStatus({ state }: FormStatusProps) {
  const alert = state.error
    ? ({ tone: "error", message: state.error } as const)
    : state.success
      ? ({ tone: "success", message: state.success } as const)
      : null;
  return <LiveAlert alert={alert} />;
}
