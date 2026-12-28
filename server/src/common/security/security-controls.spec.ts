import { BadRequestException } from '@nestjs/common';
import { createCipheriv, createHash, randomBytes } from 'crypto';
import {
  assertBufferMatchesMimeType,
  assertFilenameMatchesMimeType,
  sanitizeContentDispositionFilename,
} from '../utils/file-validation.util';
import {
  decryptGeneratedPassword,
  encryptGeneratedPassword,
  generateReadablePassword,
  generateStrongPassword,
} from '../utils/password-generator.util';
import {
  isSafeHttpUrl,
  isSafePhotoUrl,
  isSafeRelativeAppHref,
} from '../validators/safe-url.validator';
import {
  hashOAuthNonce,
  verifyOAuthNonceCookie,
} from '../../modules/google-calendar/google-calendar.crypto';
import { evaluateCsrfRequest } from './csrf.middleware';
import { SecurityRateLimiter } from './security-rate-limiter.service';

describe('Security Controls & Guardrails Unit Suite', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('SEC-01: Strong Password Generation & Vault Key Separation', () => {
    it('generates >= 16-char high-entropy CSPRNG passwords with mixed character classes', () => {
      const seen = new Set<string>();
      for (let i = 0; i < 20; i++) {
        const pwd = generateStrongPassword(16);
        const aliasPwd = generateReadablePassword('Alice');
        expect(pwd.length).toBeGreaterThanOrEqual(16);
        expect(aliasPwd.length).toBeGreaterThanOrEqual(16);
        expect(/[A-Z]/.test(pwd)).toBe(true);
        expect(/[a-z]/.test(pwd)).toBe(true);
        expect(/[0-9]/.test(pwd)).toBe(true);
        expect(/[!@#$%^&*\-_+=?]/.test(pwd)).toBe(true);
        expect(pwd.startsWith('Alic')).toBe(false);
        seen.add(pwd);
      }
      expect(seen.size).toBe(20);
    });

    it('encrypts with dedicated CREDENTIAL_VAULT_SECRET and never derives silently from JWT_ACCESS_SECRET', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = 'jwt-access-secret-value-at-least-32-chars';
      process.env.CREDENTIAL_VAULT_SECRET = 'dedicated-vault-secret-at-least-32-chars!';

      const ciphertext = encryptGeneratedPassword('SuperStrong!Pass99');
      expect(ciphertext.startsWith('v2:')).toBe(true);
      expect(decryptGeneratedPassword(ciphertext)).toBe('SuperStrong!Pass99');

      // Rotating JWT_ACCESS_SECRET must NOT affect vault decryption
      process.env.JWT_ACCESS_SECRET = 'completely-rotated-jwt-secret-value-32!';
      expect(decryptGeneratedPassword(ciphertext)).toBe('SuperStrong!Pass99');
    });

    it('rejects vault encryption in production when CREDENTIAL_VAULT_SECRET is missing or matches JWT secret', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = 'same-secret-value-at-least-32-characters!';
      delete process.env.CREDENTIAL_VAULT_SECRET;

      expect(() => encryptGeneratedPassword('TestPassword!123')).toThrow(
        /CREDENTIAL_VAULT_SECRET/i,
      );

      process.env.CREDENTIAL_VAULT_SECRET = process.env.JWT_ACCESS_SECRET;
      expect(() => encryptGeneratedPassword('TestPassword!123')).toThrow(
        /independent of JWT/i,
      );
    });

    it('requires explicit opt-in to decrypt legacy v1 tokens created under JWT_ACCESS_SECRET', () => {
      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = 'legacy-jwt-secret-at-least-32-characters';
      process.env.CREDENTIAL_VAULT_SECRET = 'new-separate-vault-secret-32-characters!';

      const legacyKey = createHash('sha256')
        .update(`wise-cred-vault::${process.env.JWT_ACCESS_SECRET}`)
        .digest();
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', legacyKey, iv);
      const enc = Buffer.concat([cipher.update('LegacyPwd!1', 'utf8'), cipher.final()]);
      const legacyEnvelope = `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${enc.toString('base64')}`;

      // Without explicit legacy opt-in, silent JWT-key derivation does not happen
      delete process.env.CREDENTIAL_VAULT_LEGACY_JWT_FALLBACK;
      expect(decryptGeneratedPassword(legacyEnvelope)).toBeNull();

      // With explicit opt-in, backward compatibility works cleanly
      process.env.CREDENTIAL_VAULT_LEGACY_JWT_FALLBACK = 'true';
      expect(decryptGeneratedPassword(legacyEnvelope)).toBe('LegacyPwd!1');
    });
  });

  describe('SEC-07: Bounded SecurityRateLimiter & Redis Fallback', () => {
    it('enforces sliding window limits and resets cleanly', async () => {
      const limiter = new SecurityRateLimiter();
      const now = 1_700_000_000_000;

      expect((await limiter.consume('ip1:login', 2, 60_000, now)).allowed).toBe(true);
      expect((await limiter.consume('ip1:login', 2, 60_000, now + 10)).allowed).toBe(true);
      const blocked = await limiter.consume('ip1:login', 2, 60_000, now + 20);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

      await limiter.reset('ip1:login');
      expect((await limiter.consume('ip1:login', 2, 60_000, now + 30)).allowed).toBe(true);
      limiter.onModuleDestroy();
    });

    it('caps in-memory buckets and prunes expired entries to prevent OOM growth', async () => {
      const limiter = new SecurityRateLimiter();
      const baseTime = 1_700_000_000_000;

      for (let i = 0; i < 10_250; i++) {
        await limiter.consume(`flood-${i}`, 5, 10_000, baseTime);
      }
      expect(limiter.getInMemoryBucketCount()).toBeLessThanOrEqual(10_000);

      const pruned = limiter.pruneExpired(baseTime + 20_000);
      expect(pruned).toBeGreaterThan(0);
      expect(limiter.getInMemoryBucketCount()).toBe(0);
      limiter.onModuleDestroy();
    });
  });

  describe('SEC-08: Strict CSRF Request Validation', () => {
    const allowed = ['https://wise.edu'];
    const opts = {
      cookieNames: ['wise_access_token', 'wise_refresh_token'],
      nodeEnv: 'production',
    };

    it('blocks cross-site Sec-Fetch-Site and mismatched Origin or Referer on cookie mutations', () => {
      expect(
        evaluateCsrfRequest(
          {
            method: 'POST',
            headers: { 'sec-fetch-site': 'cross-site' },
            cookies: { wise_access_token: 'abc' },
          },
          allowed,
          opts,
        ).allowed,
      ).toBe(false);

      expect(
        evaluateCsrfRequest(
          {
            method: 'POST',
            headers: { origin: 'https://evil.example' },
            cookies: { wise_access_token: 'abc' },
          },
          allowed,
          opts,
        ).allowed,
      ).toBe(false);

      expect(
        evaluateCsrfRequest(
          {
            method: 'PATCH',
            headers: { referer: 'https://evil.example/form' },
            cookies: { wise_access_token: 'abc' },
          },
          allowed,
          opts,
        ).allowed,
      ).toBe(false);
    });

    it('blocks cookie mutations in production when Origin, Referer, and X-Requested-With are all omitted', () => {
      expect(
        evaluateCsrfRequest(
          {
            method: 'POST',
            headers: {},
            cookies: { wise_access_token: 'abc' },
          },
          allowed,
          opts,
        ).allowed,
      ).toBe(false);
    });

    it('allows valid Origin, valid Referer, custom X-Requested-With, GET, and cookie-less Bearer requests', () => {
      expect(
        evaluateCsrfRequest(
          {
            method: 'POST',
            headers: { origin: 'https://wise.edu' },
            cookies: { wise_access_token: 'abc' },
          },
          allowed,
          opts,
        ).allowed,
      ).toBe(true);

      expect(
        evaluateCsrfRequest(
          {
            method: 'POST',
            headers: { 'x-requested-with': 'WISE-Web' },
            cookies: { wise_access_token: 'abc' },
          },
          allowed,
          opts,
        ).allowed,
      ).toBe(true);

      expect(
        evaluateCsrfRequest(
          {
            method: 'POST',
            headers: { authorization: 'Bearer tok' },
            cookies: {},
          },
          allowed,
          opts,
        ).allowed,
      ).toBe(true);
    });
  });

  describe('SEC-05 & SEC-06: Safe URLs & File Signature Validation', () => {
    it('rejects dangerous URL schemes and open-redirect paths', () => {
      expect(isSafeHttpUrl('https://mit.edu/admissions?tab=1')).toBe(true);
      expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
      expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
      expect(isSafeHttpUrl('ftp://files.example/a')).toBe(false);
      expect(isSafeHttpUrl('https://user:pass@evil.example')).toBe(false);

      expect(isSafeRelativeAppHref('/student/assignments')).toBe(true);
      expect(isSafeRelativeAppHref('//evil.com')).toBe(false);
      expect(isSafeRelativeAppHref('https://evil.com')).toBe(false);
      expect(isSafeRelativeAppHref('javascript:alert(1)')).toBe(false);

      expect(isSafePhotoUrl('/images/avatar.png')).toBe(true);
      expect(isSafePhotoUrl('https://cdn.wise.edu/a.png')).toBe(true);
      expect(isSafePhotoUrl('javascript:alert(1)')).toBe(false);
      expect(isSafePhotoUrl('http://cdn.wise.edu/a.png')).toBe(false);
      expect(isSafePhotoUrl('https://localhost/a.png')).toBe(false);
      expect(isSafePhotoUrl('https://169.254.169.254/latest/meta-data/')).toBe(false);
      expect(isSafePhotoUrl('//evil.com/a.png')).toBe(false);
    });

    it('validates file extensions, magic bytes, and Content-Disposition sanitization', () => {
      expect(() =>
        assertFilenameMatchesMimeType('transcript.pdf', 'application/pdf'),
      ).not.toThrow();
      expect(() =>
        assertFilenameMatchesMimeType('malware.html', 'application/pdf'),
      ).toThrow(BadRequestException);

      expect(() =>
        assertBufferMatchesMimeType(Buffer.from('%PDF-1.7\n'), 'application/pdf'),
      ).not.toThrow();
      expect(() =>
        assertBufferMatchesMimeType(Buffer.from('<script>alert(1)</script>'), 'application/pdf'),
      ).toThrow(BadRequestException);
      expect(() =>
        assertBufferMatchesMimeType(
          Buffer.from('<html><script>alert(1)</script></html>'),
          'text/plain',
        ),
      ).toThrow(BadRequestException);

      const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(() => assertBufferMatchesMimeType(pngHeader, 'image/png')).not.toThrow();
      expect(() => assertBufferMatchesMimeType(Buffer.from('NOTPNG'), 'image/png')).toThrow(
        BadRequestException,
      );

      // Reject image polyglots embedding script/SVG/PHP payloads after valid magic bytes
      const pngPolyglot = Buffer.concat([
        pngHeader,
        Buffer.from('<script>alert(1)</script>'),
      ]);
      expect(() => assertBufferMatchesMimeType(pngPolyglot, 'image/png')).toThrow(
        BadRequestException,
      );

      const jpegPolyglot = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        Buffer.from('<?php echo 1; ?>'),
      ]);
      expect(() => assertBufferMatchesMimeType(jpegPolyglot, 'image/jpeg')).toThrow(
        BadRequestException,
      );

      // Reject PDFs carrying embedded JavaScript or Launch actions
      expect(() =>
        assertBufferMatchesMimeType(
          Buffer.from('%PDF-1.7\n1 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj'),
          'application/pdf',
        ),
      ).toThrow(BadRequestException);

      expect(sanitizeContentDispositionFilename('a"b\r\nc/d.pdf')).toBe('a_b__c_d.pdf');
    });

    it('enforces non-consuming account lockout pre-check (isBlocked) and OAuth nonce cookie binding', async () => {
      const limiter = new SecurityRateLimiter();
      try {
        const key = 'login:acct:test-lockout';
        expect((await limiter.isBlocked(key, 3, 60_000)).allowed).toBe(true);
        await limiter.consume(key, 3, 60_000);
        await limiter.consume(key, 3, 60_000);
        expect((await limiter.isBlocked(key, 3, 60_000)).allowed).toBe(true);
        await limiter.consume(key, 3, 60_000);
        // Once threshold is reached, isBlocked blocks BEFORE Argon2id or password acceptance
        const blocked = await limiter.isBlocked(key, 3, 60_000);
        expect(blocked.allowed).toBe(false);
        expect(blocked.remaining).toBe(0);
      } finally {
        limiter.onModuleDestroy();
      }

      // OAuth session cookie binding
      const nonce = 'a1b2c3d4e5f6a1b2c3d4e5f6';
      const validCookie = hashOAuthNonce(nonce);
      expect(verifyOAuthNonceCookie(nonce, validCookie)).toBe(true);
      expect(verifyOAuthNonceCookie(nonce, undefined)).toBe(false);
      expect(verifyOAuthNonceCookie(nonce, hashOAuthNonce('different-nonce'))).toBe(false);
    });
  });
});
