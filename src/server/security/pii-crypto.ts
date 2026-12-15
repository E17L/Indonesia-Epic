import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { serverEnv } from "@/server/config/env";

const ENVELOPE_PREFIX = "enc:v1:";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function resolveOptionalAesKey(): Buffer | null {
  const rawBase64 = serverEnv().PII_ENCRYPTION_KEY_BASE64;
  if (!rawBase64) return null;
  const key = Buffer.from(rawBase64, "base64");
  if (key.length !== 32) {
    throw new Error("PII_ENCRYPTION_KEY_BASE64 must decode to exactly 32 bytes (256-bit AES key)");
  }
  return key;
}

/**
 * Encrypts sensitive PII strings (e.g., KTP/Passport `identity_number`, `tax_id_npwp`)
 * with authenticated AES-256-GCM when `PII_ENCRYPTION_KEY_BASE64` is configured (`R12`).
 * No-ops transparently when unset in local dev, and avoids double-encrypting `enc:v1:` values.
 */
export function encryptPiiField(plaintext: string | null | undefined, explicitKey?: Buffer | null): string | null {
  if (plaintext === null || plaintext === undefined) return null;
  const trimmed = plaintext.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(ENVELOPE_PREFIX)) return trimmed;

  const key = explicitKey === undefined ? resolveOptionalAesKey() : explicitKey;
  if (!key) return trimmed;

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: AUTH_TAG_LENGTH });
  const encrypted = Buffer.concat([cipher.update(trimmed, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENVELOPE_PREFIX}${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

/**
 * Decrypts `enc:v1:` AES-256-GCM PII envelopes while transparently returning legacy
 * plaintext values if unencrypted (`R12`). Throws on tampered ciphertext/auth tags.
 */
export function decryptPiiField(stored: string | null | undefined, explicitKey?: Buffer | null): string | null {
  if (stored === null || stored === undefined) return null;
  if (!stored.startsWith(ENVELOPE_PREFIX)) return stored;

  const key = explicitKey === undefined ? resolveOptionalAesKey() : explicitKey;
  if (!key) {
    throw new Error("Encrypted PII field encountered but PII_ENCRYPTION_KEY_BASE64 is not configured");
  }

  const parts = stored.slice(ENVELOPE_PREFIX.length).split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error("Malformed PII ciphertext envelope");
  }

  const iv = Buffer.from(parts[0], "base64url");
  const tag = Buffer.from(parts[1], "base64url");
  const ciphertext = Buffer.from(parts[2], "base64url");

  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/** Masks a KTP/Passport or NPWP identifier for non-privileged summary displays (`****1234`). */
export function maskSensitiveIdentifier(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}
