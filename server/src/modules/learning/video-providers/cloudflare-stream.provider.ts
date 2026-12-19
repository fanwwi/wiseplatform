import { ServiceUnavailableException } from '@nestjs/common';
import { createSign } from 'crypto';
import {
  ParsedVideoAsset,
  VideoPlaybackBuildContext,
  VideoPlaybackBuildResult,
  VideoProviderAdapter,
} from './video-provider.types';

export interface CloudflareStreamConfig {
  customerSubdomain?: string | null;
  signingKeyId?: string | null;
  signingKeyPem?: string | null;
  allowedOrigins?: string[];
}

const STREAM_UID_REGEX = /^[a-f0-9]{32}$/i;
const SAFE_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation';

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function normalizePemKey(rawPem: string): string {
  const trimmed = rawPem.trim();
  if (!trimmed) return '';
  if (trimmed.includes('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  // Cloudflare Stream API returns base64-encoded PEM private keys by default.
  const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
  if (decoded.includes('-----BEGIN')) {
    return decoded;
  }
  return trimmed.replace(/\\n/g, '\n');
}

export function normalizeCustomerHost(rawSubdomain?: string | null): string | null {
  if (!rawSubdomain) return null;
  const cleaned = rawSubdomain
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
  if (!cleaned) return null;
  if (cleaned.endsWith('.cloudflarestream.com')) {
    return cleaned;
  }
  if (/^customer-[a-z0-9-]+$/i.test(cleaned)) {
    return `${cleaned}.cloudflarestream.com`;
  }
  if (/^[a-z0-9-]+$/i.test(cleaned)) {
    return `customer-${cleaned}.cloudflarestream.com`;
  }
  return null;
}

/**
 * Cloudflare Stream Secure Video Provider.
 *
 * Security model:
 * - Videos on Cloudflare Stream must have `requireSignedURLs: true` and `allowedOrigins` set.
 * - Playback tokens are signed offline on the backend using RS256 (RSA-SHA256) with the
 *   Cloudflare Stream Signing Key ID and RSA Private Key PEM (<1ms, zero runtime API calls).
 * - Embeds `downloadable: false` and short `exp` directly in the cryptographically signed JWT.
 * - Never exposes permanent video URLs, raw video UIDs in playback links, or signing secrets.
 */
export class CloudflareStreamVideoProvider implements VideoProviderAdapter {
  readonly type = 'cloudflare_stream' as const;
  readonly label = 'Cloudflare Stream';

  constructor(private readonly getConfig: () => CloudflareStreamConfig) {}

  parse(rawUrl: string): ParsedVideoAsset | null {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      const parts = parsed.pathname.split('/').filter(Boolean);

      // Formats supported:
      // 1. https://customer-<subdomain>.cloudflarestream.com/<videoUid>/iframe|watch|manifest/...
      // 2. https://watch.cloudflarestream.com/<videoUid>
      // 3. https://iframe.videodelivery.net/<videoUid>
      // 4. https://videodelivery.net/<videoUid>
      let customerHost: string | null = null;
      let candidateUid: string | null = null;

      if (host.endsWith('.cloudflarestream.com')) {
        if (host.startsWith('customer-')) {
          customerHost = host;
        }
        candidateUid = parts[0] ?? null;
      } else if (host === 'iframe.videodelivery.net' || host === 'videodelivery.net') {
        candidateUid = parts[0] ?? null;
      } else {
        return null;
      }

      if (!candidateUid || !STREAM_UID_REGEX.test(candidateUid)) {
        return null;
      }

      return {
        provider: this.type,
        providerLabel: this.label,
        assetId: candidateUid.toLowerCase(),
        customerHost,
        protectionLevel: 'SIGNED_PRIVATE',
        supportsSignedTokens: true,
        supportsDomainRestriction: true,
        migrationRecommended: false,
      };
    } catch {
      return null;
    }
  }

  signPlaybackToken(
    videoUid: string,
    ttlSeconds: number,
    nowSeconds = Math.floor(Date.now() / 1000),
  ): string {
    const config = this.getConfig();
    const keyId = config.signingKeyId?.trim();
    const rawPem = config.signingKeyPem?.trim();

    if (!keyId || !rawPem) {
      throw new ServiceUnavailableException(
        'Cloudflare Stream signing credentials are not configured on the backend. Configure CLOUDFLARE_STREAM_SIGNING_KEY_ID and CLOUDFLARE_STREAM_SIGNING_KEY_PEM for private video playback.',
      );
    }

    const pem = normalizePemKey(rawPem);
    const header = {
      alg: 'RS256',
      kid: keyId,
    };
    const payload = {
      sub: videoUid,
      kid: keyId,
      exp: nowSeconds + ttlSeconds,
      nbf: nowSeconds - 5,
      downloadable: false,
      accessRules: [{ type: 'any', action: 'allow' }],
    };

    const signingInput = `${toBase64Url(JSON.stringify(header))}.${toBase64Url(
      JSON.stringify(payload),
    )}`;

    const signer = createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = signer.sign(pem);

    return `${signingInput}.${toBase64Url(signature)}`;
  }

  buildPlayback(ctx: VideoPlaybackBuildContext): VideoPlaybackBuildResult {
    const videoUid = ctx.asset.assetId;
    if (!videoUid || !STREAM_UID_REGEX.test(videoUid)) {
      return {
        playbackMode: 'UNSUPPORTED',
        embedUrl: null,
        customControlsRequired: false,
        sandbox: SAFE_IFRAME_SANDBOX,
        disableDownload: true,
        disableContextMenu: true,
        protectionLevel: 'UNPROTECTED_EXTERNAL',
        supportsSignedTokens: false,
        supportsDomainRestriction: false,
      };
    }

    const config = this.getConfig();
    const resolvedHost =
      normalizeCustomerHost(config.customerSubdomain) ||
      ctx.asset.customerHost ||
      'iframe.videodelivery.net';

    const signedJwt = this.signPlaybackToken(videoUid, ctx.ttlSeconds);
    const params = new URLSearchParams({
      preload: 'auto',
      letterboxColor: 'transparent',
    });

    return {
      playbackMode: 'SIGNED_EMBED',
      embedUrl: `https://${resolvedHost}/${signedJwt}/iframe?${params.toString()}`,
      customControlsRequired: false,
      sandbox: SAFE_IFRAME_SANDBOX,
      disableDownload: true,
      disableContextMenu: true,
      protectionLevel: 'SIGNED_PRIVATE',
      supportsSignedTokens: true,
      supportsDomainRestriction: true,
    };
  }
}
