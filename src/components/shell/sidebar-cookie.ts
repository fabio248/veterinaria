/**
 * The desktop sidebar's collapsed/expanded state, remembered per user and per device in a cookie
 * (no server mutation, no schema). The layout reads it on the server so the first render is
 * already right; the client writes it when the toggle is pressed.
 *
 * Name: `vet_sidebar_<userId>`, so people sharing a clinic computer each keep their own state.
 * Value: `collapsed` | `expanded`; anything else (or no cookie) means expanded.
 */
export type SidebarState = 'collapsed' | 'expanded'

const COOKIE_PREFIX = 'vet_sidebar_'
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365

/** Cookie name for this user. Characters outside [A-Za-z0-9_-] are dropped so it's always a valid cookie name. */
export function sidebarCookieName(userId: string): string {
  return `${COOKIE_PREFIX}${userId.replace(/[^A-Za-z0-9_-]/g, '')}`
}

export function parseSidebarState(value: string | undefined): SidebarState {
  return value === 'collapsed' ? 'collapsed' : 'expanded'
}

/** `document.cookie` assignment for the state: whole site, one year, not sent cross-site. */
export function serializeSidebarCookie(name: string, state: SidebarState, secure: boolean): string {
  return `${name}=${state}; Path=/; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax${secure ? '; Secure' : ''}`
}
