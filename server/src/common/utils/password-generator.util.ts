import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomInt,
} from 'crypto';

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'z',
  з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c',
  ч: 'c', ш: 's', щ: 's', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'u', я: 'a',
};

const SYMBOLS = ['!', '@', '#', '$', '%', '*', '&'];

function extractNamePrefix(fullName: string): string {
  const lowered = (fullName || '').trim().toLowerCase();
  let transliterated = '';
  for (const ch of lowered) {
    if (ch >= 'a' && ch <= 'z') {
      transliterated += ch;
    } else if (CYRILLIC_TO_LATIN[ch]) {
      transliterated += CYRILLIC_TO_LATIN[ch];
    }
    if (transliterated.length >= 4) break;
  }
  const letters = transliterated.replace(/[^a-z]/g, '');
  const base = (letters.length >= 2 ? letters : 'wise').slice(0, 4);
  return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase();
}

/**
 * Generates an easy-to-share 8-character password composed of:
 *   name letters (up to 4 chars, capitalized) + random digits + symbol
 * Example: "Ali482!9" or "Sara739!" (always <= 8 chars, contains upper + lower + digit + symbol).
 */
export function generateReadablePassword(fullName: string): string {
  const prefix = extractNamePrefix(fullName); // 2..4 chars (1 upper + 1..3 lower)
  const symbol = SYMBOLS[randomInt(0, SYMBOLS.length)];
  const digitCount = Math.max(2, 8 - prefix.length - 1);
  let digits = '';
  for (let i = 0; i < digitCount; i++) {
    digits += String(randomInt(0, 10));
  }
  return `${prefix}${digits}${symbol}`.slice(0, 8);
}

function deriveVaultKey(): Buffer {
  const secret =
    process.env.CREDENTIAL_VAULT_SECRET ||
    process.env.JWT_ACCESS_SECRET ||
    'wise-local-vault-key-fallback';
  return createHash('sha256').update(`wise-cred-vault::${secret}`).digest();
}

/**
 * Encrypts a generated password using AES-256-GCM so it is never stored in
 * plaintext in PostgreSQL, yet remains recoverable strictly for Admin users.
 */
export function encryptGeneratedPassword(plainPassword: string): string {
  const key = deriveVaultKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainPassword, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptGeneratedPassword(
  stored: string | null | undefined,
): string | null {
  if (!stored || !stored.startsWith('v1:')) return null;
  try {
    const [, ivB64, tagB64, dataB64] = stored.split(':');
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const key = deriveVaultKey();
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
