/**
 * In-memory limiter for failed logins, keyed per email + IP and per email.
 *
 * v1 limitation: state lives in the process, so it resets on restart and is
 * not shared between instances. Move to a shared store before scaling out.
 */

const WINDOW_MS = 15 * 60 * 1000;
/** Failed attempts allowed for one email from one IP within the window. */
const MAX_PER_EMAIL_AND_IP = 5;
/** Failed attempts allowed for one email from any IP (guards IP rotation). */
const MAX_PER_EMAIL = 20;

type Bucket = { failures: number; resetAt: number };

const buckets = new Map<string, Bucket>();

function keysFor(email: string, ip: string) {
  const normalized = email.trim().toLowerCase();
  return [
    { key: `email-ip:${normalized}:${ip}`, max: MAX_PER_EMAIL_AND_IP },
    { key: `email:${normalized}`, max: MAX_PER_EMAIL },
  ];
}

function activeBucket(key: string, now: number) {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.delete(key);
    return undefined;
  }
  return bucket;
}

/** True when the email (from this IP) has too many recent failed logins. */
export function isLoginBlocked(email: string, ip: string, now = Date.now()) {
  return keysFor(email, ip).some(({ key, max }) => {
    const bucket = activeBucket(key, now);
    return bucket !== undefined && bucket.failures >= max;
  });
}

export function recordLoginFailure(email: string, ip: string, now = Date.now()) {
  for (const { key } of keysFor(email, ip)) {
    const bucket = activeBucket(key, now) ?? { failures: 0, resetAt: now + WINDOW_MS };
    bucket.failures += 1;
    buckets.set(key, bucket);
  }
}

/** Clears the email + IP counter after a successful login. */
export function clearLoginFailures(email: string, ip: string) {
  const [emailAndIp] = keysFor(email, ip);
  buckets.delete(emailAndIp.key);
}
