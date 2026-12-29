// AES-256-GCM encryption for SB24 master credentials at rest.
//
// Key comes from SB24_CREDENTIAL_KEY (see .env.example): either a 64-char hex
// string (raw 32-byte key) or any non-empty passphrase (stretched via
// scrypt with a fixed app salt). Missing key => encrypt/decrypt throws
// MissingEncryptionKeyError, which API routes surface as a clear 500 with the
// setup instruction — configs never silently store plaintext.

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "crypto";

const APP_SALT = "luckyspin:SB24Config:master-password:v1";

export class MissingEncryptionKeyError extends Error {
  constructor() {
    super(
      "SB24_CREDENTIAL_KEY is not configured. Set it in the environment (a long random string) before storing master credentials."
    );
    this.name = "MissingEncryptionKeyError";
  }
}

function loadKey(): Buffer {
  const secret = process.env.SB24_CREDENTIAL_KEY;
  if (!secret || secret.trim().length < 8) {
    throw new MissingEncryptionKeyError();
  }
  // Hex of exactly 32 bytes is used raw; anything else is stretched.
  if (secret.length === 64 && /^[0-9a-fA-F]+$/.test(secret)) {
    return Buffer.from(secret, "hex");
  }
  return scryptSync(secret, APP_SALT, 32);
}

/** Format: v1:<iv-b64>:<tag-b64>:<ciphertext-b64> */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", loadKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

export function decryptSecret(blob: string): string {
  const parts = blob.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new SB24KeyMismatchError(
      "Stored credentials are malformed (not an SB24 encrypted blob)."
    );
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      loadKey(),
      Buffer.from(parts[1], "base64")
    );
    decipher.setAuthTag(Buffer.from(parts[2], "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch (e: unknown) {
    // AES-GCM tag mismatch: the blob was encrypted with a DIFFERENT key than
    // this environment provides (e.g. a database synced from production while
    // the local SB24_CREDENTIAL_KEY differs). Node's raw message here is the
    // cryptic "Unsupported state or unable to authenticate data" — say what
    // that actually means instead.
    if (e instanceof MissingEncryptionKeyError) throw e;
    throw new SB24KeyMismatchError(
      "Stored credentials cannot be decrypted by this environment's key (they were encrypted in a different environment). Re-save the password, or make SB24_CREDENTIAL_KEY match the environment that stored it."
    );
  }
}

/** Raised when an encrypted blob cannot be decrypted by this environment's key. */
export class SB24KeyMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SB24KeyMismatchError";
  }
}

/** Tolerant read: null instead of throwing when the blob is undecryptable here. */
export function tryDecryptSecret(blob: string | null | undefined): string | null {
  if (!blob) return null;
  try {
    return decryptSecret(blob);
  } catch {
    return null;
  }
}
