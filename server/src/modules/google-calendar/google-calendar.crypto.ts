import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'crypto';
import { UserRole } from '@prisma/client';

const DEV_FALLBACK_GCAL_KEY = 'wise-dev-only-google-calendar-encryption-key-not-for-prod';

function getEncryptionKeySecret(): string {
  const configured = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim();
  const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();

  if (configured && configured.length >= 16) {
    if (
      configured === process.env.JWT_ACCESS_SECRET ||
      configured === process.env.JWT_REFRESH_SECRET
    ) {
      throw new Error(
        'GOOGLE_TOKEN_ENCRYPTION_KEY must be strictly independent of JWT signing secrets.',
      );
    }
    return configured;
  }

  if (nodeEnv === 'production') {
    throw new Error(
      'GOOGLE_TOKEN_ENCRYPTION_KEY (>= 32 chars) is required in production for Google Calendar integration.',
    );
  }

  return DEV_FALLBACK_GCAL_KEY;
}

function deriveAesKey(): Buffer {
  return createHash('sha256')
    .update(`wise-google-token-v1::${getEncryptionKeySecret()}`)
    .digest();
}

export function encryptGoogleToken(plaintext: string): string {
  const key = deriveAesKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptGoogleToken(payload: string | null | undefined): string | null {
  if (!payload || !payload.startsWith('v1:')) return null;
  const parts = payload.split(':');
  if (parts.length !== 4) return null;
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = deriveAesKey();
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

export interface SignedOAuthStatePayload {
  userId: string;
  role: UserRole;
  returnOrigin?: string;
  returnPath?: string;
  nonce: string;
  exp: number;
}

function deriveStateHmacKey(): Buffer {
  return createHash('sha256')
    .update(`wise-google-oauth-state::${getEncryptionKeySecret()}`)
    .digest();
}

export function signOAuthState(
  userId: string,
  role: UserRole,
  returnOrigin?: string,
  returnPath?: string,
): string {
  const payload: SignedOAuthStatePayload = {
    userId,
    role,
    ...(returnOrigin ? { returnOrigin } : {}),
    ...(returnPath ? { returnPath } : {}),
    nonce: randomBytes(12).toString('hex'),
    exp: Date.now() + 15 * 60_000, // 15 minutes
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sig = createHmac('sha256', deriveStateHmacKey())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export const GCAL_OAUTH_STATE_COOKIE = 'wise_gcal_oauth_state';

export function hashOAuthNonce(nonce: string): string {
  return createHash('sha256').update(`wise-gcal-nonce::${nonce}`).digest('hex');
}

export function verifyOAuthNonceCookie(
  nonce: string,
  cookieHash: string | undefined,
): boolean {
  if (!nonce || !cookieHash || typeof cookieHash !== 'string') return false;
  const expected = hashOAuthNonce(nonce);
  const actualBuf = Buffer.from(cookieHash.trim(), 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function verifyOAuthState(
  token: string | undefined,
): SignedOAuthStatePayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = createHmac('sha256', deriveStateHmacKey())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedOAuthStatePayload;
    if (
      !parsed.userId ||
      !parsed.role ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
