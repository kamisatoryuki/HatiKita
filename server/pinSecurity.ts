import crypto from "crypto";

export const PIN_ALGORITHM = "pbkdf2-sha256";
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEYLEN = 32;
const PBKDF2_DIGEST = "sha256";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 2 * 60 * 1000; // 2 minutes
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface AttemptRecord {
  failures: number;
  lockedUntilMs: number;
  lastAttemptMs: number;
}

const attemptMap = new Map<string, AttemptRecord>();
const unlockTokens = new Map<string, number>(); // token -> expiresAtMs

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

export function hashPinServer(pin: string): {
  hash: string;
  salt: string;
  algorithm: string;
} {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .pbkdf2Sync(pin, salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString("hex");
  return { hash: derived, salt, algorithm: PIN_ALGORITHM };
}

export function verifyPinServer(
  pin: string,
  storedHashHex: string | null | undefined,
  storedSaltHex: string | null | undefined,
  algorithm?: string | null
): boolean {
  if (!storedHashHex || !storedSaltHex) return false;
  if (algorithm && algorithm !== PIN_ALGORITHM) return false;

  try {
    const derivedBuf = crypto.pbkdf2Sync(
      pin,
      storedSaltHex,
      PBKDF2_ITERATIONS,
      PBKDF2_KEYLEN,
      PBKDF2_DIGEST
    );
    const storedBuf = Buffer.from(storedHashHex, "hex");
    if (derivedBuf.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, storedBuf);
  } catch {
    return false;
  }
}

export function getPinThrottleState(clientKey: string): {
  allowed: boolean;
  lockedUntilMs: number;
  retryAfterSec: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const record = attemptMap.get(clientKey);
  if (!record) {
    return {
      allowed: true,
      lockedUntilMs: 0,
      retryAfterSec: 0,
      remainingAttempts: MAX_FAILED_ATTEMPTS,
    };
  }

  if (record.lockedUntilMs > now) {
    return {
      allowed: false,
      lockedUntilMs: record.lockedUntilMs,
      retryAfterSec: Math.ceil((record.lockedUntilMs - now) / 1000),
      remainingAttempts: 0,
    };
  }

  // Expired lockout resets failures
  if (record.lockedUntilMs > 0 && record.lockedUntilMs <= now) {
    attemptMap.delete(clientKey);
    return {
      allowed: true,
      lockedUntilMs: 0,
      retryAfterSec: 0,
      remainingAttempts: MAX_FAILED_ATTEMPTS,
    };
  }

  return {
    allowed: true,
    lockedUntilMs: 0,
    retryAfterSec: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - record.failures),
  };
}

export function recordFailedPinAttempt(clientKey: string): {
  lockedUntilMs: number;
  retryAfterSec: number;
  remainingAttempts: number;
} {
  const now = Date.now();
  const existing = attemptMap.get(clientKey);
  const failures = (existing ? existing.failures : 0) + 1;
  const lockedUntilMs = failures >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_DURATION_MS : 0;

  attemptMap.set(clientKey, {
    failures,
    lockedUntilMs,
    lastAttemptMs: now,
  });

  return {
    lockedUntilMs,
    retryAfterSec: lockedUntilMs > 0 ? Math.ceil(LOCKOUT_DURATION_MS / 1000) : 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
  };
}

export function resetPinAttempts(clientKey: string): void {
  attemptMap.delete(clientKey);
}

export function issueUnlockToken(): string {
  const now = Date.now();
  for (const [tok, exp] of unlockTokens.entries()) {
    if (exp <= now) unlockTokens.delete(tok);
  }
  const token = crypto.randomBytes(24).toString("hex");
  unlockTokens.set(token, now + TOKEN_TTL_MS);
  return token;
}

export function isValidUnlockToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const expiresAt = unlockTokens.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    unlockTokens.delete(token);
    return false;
  }
  return true;
}

export function revokeUnlockToken(token: string | undefined | null): void {
  if (token) {
    unlockTokens.delete(token);
  }
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}
