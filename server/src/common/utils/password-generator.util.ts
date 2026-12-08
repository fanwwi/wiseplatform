import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomInt,
} from 'crypto';

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijkmnopqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SYMBOL_CHARS = '!@#$%^&*-_+=?';
const ALL_CHARS = `${UPPER_CHARS}${LOWER_CHARS}${DIGIT_CHARS}${SYMBOL_CHARS}`;

// Distinct non-production fallback ONLY when NODE_ENV !== 'production' and CREDENTIAL_VAULT_SECRET is unset.
// NEVER derives from JWT signing secrets.
const DEV_ONLY_VAULT_SECRET = 'wise-non-production-ephemeral-dev-vault-key';

function pickChar(alphabet: string): string {
  return alphabet[randomInt(0, alphabet.length)];
}

/**
 * Generates a high-entropy CSPRNG password (default 16 chars) containing at least
 * one uppercase letter, lowercase letter, digit, and special symbol, Fisher-Yates shuffled.
 */
export function generateStrongPassword(length = 16): string {
  const safeLength = Math.max(14, Math.min(64, Math.floor(length)));
  const chars: string[] = [
    pickChar(UPPER_CHARS),
    pickChar(LOWER_CHARS),
    pickChar(DIGIT_CHARS),
    pickChar(SYMBOL_CHARS),
  ];

  while (chars.length < safeLength) {
    chars.push(pickChar(ALL_CHARS));
  }

  // CSPRNG Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

/**
 * Backward-compatible alias preserved for callers importing `generateReadablePassword`.
 * Returns a strong >= 16-character CSPRNG password.
 */
export function generateReadablePassword(_fullName?: string): string {
  return generateStrongPassword(16);
}

function getDedicatedVaultSecret(): string {
  const secret = process.env.CREDENTIAL_VAULT_SECRET?.trim();
  const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();

  if (secret && secret.length >= 16) {
    if (
      secret === process.env.JWT_ACCESS_SECRET ||
      secret === process.env.JWT_REFRESH_SECRET
    ) {
      throw new Error(
        'CREDENTIAL_VAULT_SECRET must be strictly independent of JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.',
      );
    }
    return secret;
  }

  if (nodeEnv === 'production') {
    throw new Error(
      'CREDENTIAL_VAULT_SECRET (>= 32 chars, distinct from JWT secrets) is required in production.',
    );
  }

  return DEV_ONLY_VAULT_SECRET;
}

function deriveVaultKeyV2(): Buffer {
  const secret = getDedicatedVaultSecret();
  return createHash('sha256').update(`wise-cred-vault-v2::${secret}`).digest();
}

function deriveVaultKeyV1WithDedicatedSecret(): Buffer | null {
  const secret = process.env.CREDENTIAL_VAULT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();
    if (nodeEnv === 'production') return null;
    return createHash('sha256').update(`wise-cred-vault::${DEV_ONLY_VAULT_SECRET}`).digest();
  }
  return createHash('sha256').update(`wise-cred-vault::${secret}`).digest();
}

function deriveExplicitLegacyJwtKey(): Buffer | null {
  if (process.env.CREDENTIAL_VAULT_LEGACY_JWT_FALLBACK !== 'true') {
    return null;
  }
  const legacySecret =
    process.env.JWT_ACCESS_SECRET || 'wise-local-vault-key-fallback';
  return createHash('sha256').update(`wise-cred-vault::${legacySecret}`).digest();
}

function decryptAes256Gcm(
  key: Buffer,
  ivB64: string,
  tagB64: string,
  dataB64: string,
): string | null {
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Encrypts an auto-generated onboarding password using AES-256-GCM (v2 envelope)
 * keyed strictly by dedicated CREDENTIAL_VAULT_SECRET (never JWT signing secrets).
 */
export function encryptGeneratedPassword(plainPassword: string): string {
  const key = deriveVaultKeyV2();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainPassword, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v2:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptGeneratedPassword(
  stored: string | null | undefined,
): string | null {
  if (!stored) return null;

  if (stored.startsWith('v2:')) {
    const [, ivB64, tagB64, dataB64] = stored.split(':');
    if (!ivB64 || !tagB64 || !dataB64) return null;
    try {
      return decryptAes256Gcm(deriveVaultKeyV2(), ivB64, tagB64, dataB64);
    } catch {
      return null;
    }
  }

  if (stored.startsWith('v1:')) {
    const [, ivB64, tagB64, dataB64] = stored.split(':');
    if (!ivB64 || !tagB64 || !dataB64) return null;

    const dedicatedV1Key = deriveVaultKeyV1WithDedicatedSecret();
    if (dedicatedV1Key) {
      const plain = decryptAes256Gcm(dedicatedV1Key, ivB64, tagB64, dataB64);
      if (plain !== null) return plain;
    }

    // Legacy pre-vault-separation rows can only be decrypted if operators explicitly opt in
    const legacyKey = deriveExplicitLegacyJwtKey();
    if (legacyKey) {
      return decryptAes256Gcm(legacyKey, ivB64, tagB64, dataB64);
    }
  }

  return null;
}
