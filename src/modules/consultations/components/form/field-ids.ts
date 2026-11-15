/** Ids of a field's helper elements, derived from the control id. */
export function fieldIds(id: string) {
  return { requirement: `${id}-requirement`, hint: `${id}-hint`, error: `${id}-error`, unit: `${id}-unit`, counter: `${id}-counter` };
}

/** `aria-describedby` from the ids that are present, or undefined when none. */
export function describedBy(...ids: (string | false | null | undefined)[]): string | undefined {
  const present = ids.filter(Boolean);
  return present.length > 0 ? present.join(" ") : undefined;
}

export function hasErrors(errors: readonly string[] | undefined): errors is readonly string[] {
  return Boolean(errors && errors.length > 0);
}
