/** Client IP as forwarded by the platform proxy (Railway sets x-forwarded-for). */
export function clientIp(headers: Headers | undefined): string | null {
  return headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}

export function userAgent(headers: Headers | undefined): string | null {
  return headers?.get("user-agent") ?? null;
}
