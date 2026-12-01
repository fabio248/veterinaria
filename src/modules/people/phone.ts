const SV_COUNTRY_CODE = '503'
const SV_PHONE_LENGTH = 8

/** Digits of a Salvadoran phone (8 digits), accepting `+503`, spaces and hyphens. */
export function canonicalPhone(value: string): string | null {
  let digits = value.replace(/\D/g, '')
  if (digits.length === SV_PHONE_LENGTH + SV_COUNTRY_CODE.length && digits.startsWith(SV_COUNTRY_CODE)) {
    digits = digits.slice(SV_COUNTRY_CODE.length)
  }
  return digits.length === SV_PHONE_LENGTH ? digits : null
}

export function formatPhone(digits: string): string {
  return `${digits.slice(0, 4)}-${digits.slice(4)}`
}

/** `••••-5512` */
export function maskPhone(digits: string): string {
  return `••••-${digits.slice(4)}`
}
