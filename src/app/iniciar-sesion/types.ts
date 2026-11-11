export type LoginFormState = {
  error?: string;
  /** Echoed back so the email field keeps its value after a failed attempt. */
  email?: string;
};
