/**
 * Reformats a digit-mask input in place and keeps the caret after the same number of
 * digits, so editing mid-value or deleting doesn't jump the caret to the end.
 * Call it from `onChange` before handing the event on: the handler then reads the
 * masked `event.target.value`, and React sees a value equal to the DOM's.
 */
export function applyDigitMask(input: HTMLInputElement, format: (value: string) => string): void {
  const raw = input.value
  const formatted = format(raw)
  if (formatted === raw) return

  const caret = input.selectionStart ?? raw.length
  const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length
  input.value = formatted

  let position = 0
  for (let seen = 0; position < formatted.length && seen < digitsBeforeCaret; position++) {
    if (/\d/.test(formatted[position])) seen++
  }
  if (document.activeElement === input) input.setSelectionRange(position, position)
}
