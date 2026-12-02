const DUI_INPUT = /^\d{8}-?\d$/

/** Digits only, if the input has the DUI shape (`00000000-0`, hyphen optional). */
export function parseDui(value: string): string | null {
  const trimmed = value.trim()
  if (!DUI_INPUT.test(trimmed)) return null
  return trimmed.replace('-', '')
}

/** d₉ = (10 − (Σᵢ₌₁..₈ dᵢ·(10−i)) mod 10) mod 10 */
export function isValidDuiDigits(digits: string): boolean {
  if (!/^\d{9}$/.test(digits)) return false
  let sum = 0
  for (let i = 0; i < 8; i++) {
    sum += Number(digits[i]) * (9 - i)
  }
  return (10 - (sum % 10)) % 10 === Number(digits[8])
}

/** Canonical 9-digit DUI, or null if malformed or the check digit is wrong. */
export function canonicalDui(value: string): string | null {
  const digits = parseDui(value)
  return digits !== null && isValidDuiDigits(digits) ? digits : null
}

export function formatDui(digits: string): string {
  return `${digits.slice(0, 8)}-${digits.slice(8)}`
}

/** Search results reveal only the check digit: `········-4`. */
export function maskDui(digits: string): string {
  return `········-${digits.slice(8)}`
}

/** Input mask while typing: `00000000-0`. Keeps at most 9 digits. */
export function formatDuiInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 9)
  return digits.length > 8 ? formatDui(digits) : digits
}
