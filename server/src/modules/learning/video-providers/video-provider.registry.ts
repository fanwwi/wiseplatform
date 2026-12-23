import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { AuthenticatedUser } from '../../../common/interfaces/authenticated-user.interface';
import { isSafeHttpUrl } from '../../../common/validators/safe-url.validator';
import {
  CloudflareStreamConfig,
  CloudflareStreamVideoProvider,
} from './cloudflare-stream.provider';
import { LoomVideoProvider } from './loom.provider';
import { VimeoVideoProvider } from './vimeo.provider';
import {
  ParsedVideoAsset,
  PlaybackSessionResponse,
  VideoProviderAdapter,
  VideoSecuritySummary,
} from './video-provider.types';
import { YouTubeVideoProvider } from './youtube.provider';

const SAFE_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation';

export interface WisePlaybackTokenClaims {
  sub: string;
  role: string;
  studentId?: string | null;
  lessonId: string;
  videoId: string;
  provider: string;
  jti: string;
  iat: number;
  exp: number;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(encoded: string): Buffer {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

@Injectable()
export class VideoProviderRegistry {
  private readonly adapters: VideoProviderAdapter[];

  constructor(@Optional() private readonly configService?: ConfigService) {
    const cloudflareProvider = new CloudflareStreamVideoProvider(() =>
      this.getCloudflareConfig(),
    );
    this.adapters = [
      cloudflareProvider,
      new YouTubeVideoProvider(),
      new VimeoVideoProvider(),
      new LoomVideoProvider(),
    ];
  }

  private getStringConfig(key: string, fallback = ''): string {
    const fromService = this.configService?.get<string>(key);
    if (typeof fromService === 'string' && fromService.length > 0) {
      return fromService;
    }
    return process.env[key] ?? fallback;
  }

  private getNumberConfig(key: string, fallback: number): number {
    const fromService = this.configService?.get<number>(key);
    if (typeof fromService === 'number' && Number.isFinite(fromService)) {
      return fromService;
    }
    const raw = process.env[key];
    if (raw !== undefined && raw !== '') {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
  }

  private getBooleanConfig(key: string, fallback: boolean): boolean {
    const fromService = this.configService?.get<boolean>(key);
    if (typeof fromService === 'boolean') return fromService;
    const raw = process.env[key];
    if (raw === undefined || raw === '') return fallback;
    const norm = raw.trim().toLowerCase();
    if (norm === 'true' || norm === '1') return true;
    if (norm === 'false' || norm === '0') return false;
    return fallback;
  }

  private getCloudflareConfig(): CloudflareStreamConfig {
    const rawOrigins = this.getStringConfig(
      'CLOUDFLARE_STREAM_ALLOWED_ORIGINS',
      this.getStringConfig('FRONTEND_ORIGIN', ''),
    );
    const allowedOrigins = rawOrigins
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);

    return {
      customerSubdomain:
        this.getStringConfig('CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN') || null,
      signingKeyId:
        this.getStringConfig('CLOUDFLARE_STREAM_SIGNING_KEY_ID') || null,
      signingKeyPem:
        this.getStringConfig('CLOUDFLARE_STREAM_SIGNING_KEY_PEM') || null,
      allowedOrigins,
    };
  }

  getPlaybackTokenTtlSeconds(): number {
    const raw = this.getNumberConfig('VIDEO_PLAYBACK_TOKEN_TTL_SECONDS', 900);
    return Math.min(3600, Math.max(60, Math.floor(raw)));
  }

  isWatermarkEnabled(): boolean {
    return this.getBooleanConfig('VIDEO_WATERMARK_ENABLED', true);
  }

  isCloudflareStreamConfigured(): boolean {
    const cfg = this.getCloudflareConfig();
    return Boolean(cfg.signingKeyId && cfg.signingKeyPem);
  }

  private resolvePlaybackSigningKey(): Buffer {
    const explicit = this.getStringConfig('VIDEO_PLAYBACK_TOKEN_SECRET').trim();
    if (explicit.length >= 32) {
      return createHash('sha256')
        .update(`wise-video-playback::v1::${explicit}`)
        .digest();
    }
    const jwtFallback = this.getStringConfig(
      'JWT_ACCESS_SECRET',
      'wise-dev-playback-fallback-secret-key-change-me',
    ).trim();
    return createHash('sha256')
      .update(`wise-video-playback-derived::v1::${jwtFallback}`)
      .digest();
  }

  resolveAllowedClientOrigin(candidateOrigin?: string | null): string | null {
    const configured = this.getStringConfig(
      'FRONTEND_ORIGIN',
      'http://localhost:3000',
    )
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter((o) => Boolean(o) && o !== '*');

    if (candidateOrigin) {
      const normalized = candidateOrigin.trim().replace(/\/+$/, '');
      if (configured.includes(normalized)) {
        return normalized;
      }
    }
    return configured[0] ?? null;
  }

  parseVideoSource(rawUrl: string | null | undefined): ParsedVideoAsset | null {
    const trimmed = String(rawUrl ?? '').trim();
    if (!trimmed || !isSafeHttpUrl(trimmed)) {
      return null;
    }

    for (const adapter of this.adapters) {
      const parsed = adapter.parse(trimmed);
      if (parsed) {
        return parsed;
      }
    }

    return {
      provider: 'external',
      providerLabel: 'External Link',
      assetId: null,
      protectionLevel: 'UNPROTECTED_EXTERNAL',
      supportsSignedTokens: false,
      supportsDomainRestriction: false,
      migrationRecommended: true,
    };
  }

  inspectVideoSecurity(
    rawUrl: string | null | undefined,
  ): VideoSecuritySummary {
    const parsed = this.parseVideoSource(rawUrl);
    if (!parsed) {
      return {
        provider: 'external',
        providerLabel: 'Unknown',
        protectionLevel: 'UNPROTECTED_EXTERNAL',
        supportsSignedTokens: false,
        migrationRecommended: true,
      };
    }
    return {
      provider: parsed.provider,
      providerLabel: parsed.providerLabel,
      protectionLevel: parsed.protectionLevel,
      supportsSignedTokens: parsed.supportsSignedTokens,
      migrationRecommended: parsed.migrationRecommended,
    };
  }

  signWisePlaybackToken(claims: Omit<WisePlaybackTokenClaims, 'jti' | 'iat' | 'exp'>, ttlSeconds: number): {
    token: string;
    expiresAt: string;
  } {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const exp = nowSeconds + ttlSeconds;
    const header = { alg: 'HS256', typ: 'JWT' };
    const payload: WisePlaybackTokenClaims = {
      ...claims,
      jti: randomUUID(),
      iat: nowSeconds,
      exp,
    };
    const signingInput = `${toBase64Url(JSON.stringify(header))}.${toBase64Url(
      JSON.stringify(payload),
    )}`;
    const sig = createHmac('sha256', this.resolvePlaybackSigningKey())
      .update(signingInput)
      .digest();

    return {
      token: `${signingInput}.${toBase64Url(sig)}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verifyWisePlaybackToken(token: string): WisePlaybackTokenClaims | null {
    try {
      const parts = String(token ?? '').split('.');
      if (parts.length !== 3) return null;
      const [headerB64, payloadB64, sigB64] = parts;
      const signingInput = `${headerB64}.${payloadB64}`;
      const expected = createHmac('sha256', this.resolvePlaybackSigningKey())
        .update(signingInput)
        .digest();
      const actual = fromBase64Url(sigB64);
      if (
        expected.length !== actual.length ||
        !timingSafeEqual(expected, actual)
      ) {
        return null;
      }
      const claims = JSON.parse(
        fromBase64Url(payloadB64).toString('utf8'),
      ) as WisePlaybackTokenClaims;
      const nowSeconds = Math.floor(Date.now() / 1000);
      if (typeof claims.exp !== 'number' || claims.exp <= nowSeconds) {
        return null;
      }
      return claims;
    } catch {
      return null;
    }
  }

  createPlaybackSession(params: {
    actor: AuthenticatedUser;
    lessonId: string;
    videoId: string;
    sourceUrl: string;
    requestOrigin?: string | null;
  }): PlaybackSessionResponse {
    const ttlSeconds = this.getPlaybackTokenTtlSeconds();
    const asset = this.parseVideoSource(params.sourceUrl);
    const clientOrigin = this.resolveAllowedClientOrigin(params.requestOrigin);
    const viewerRole =
      params.actor.role === 'ADMIN'
        ? 'ADMIN'
        : params.actor.role === 'CURATOR'
          ? 'CURATOR'
          : params.actor.role === 'MENTOR'
            ? 'MENTOR'
            : 'STUDENT';

    const adapter = asset
      ? this.adapters.find((a) => a.type === asset.provider) ?? null
      : null;

    const buildResult =
      asset && adapter
        ? adapter.buildPlayback({
            asset,
            ttlSeconds,
            clientOrigin,
            viewerRole,
          })
        : {
            playbackMode: 'UNSUPPORTED' as const,
            embedUrl: null,
            customControlsRequired: false,
            sandbox: SAFE_IFRAME_SANDBOX,
            disableDownload: true,
            disableContextMenu: true,
            protectionLevel: 'UNPROTECTED_EXTERNAL' as const,
            supportsSignedTokens: false,
            supportsDomainRestriction: false,
            providerNotice:
              'This video source does not support protected embedded playback inside WISE. Migrate it to Cloudflare Stream.',
          };

    const provider = asset?.provider ?? 'external';
    const providerLabel = asset?.providerLabel ?? 'External Link';

    const { token, expiresAt } = this.signWisePlaybackToken(
      {
        sub: params.actor.id,
        role: params.actor.role,
        studentId: params.actor.studentProfileId ?? null,
        lessonId: params.lessonId,
        videoId: params.videoId,
        provider,
      },
      ttlSeconds,
    );

    const watermark =
      viewerRole === 'STUDENT' && this.isWatermarkEnabled()
        ? {
            enabled: true,
            text: params.actor.fullName || params.actor.email,
            subtext: params.actor.email,
          }
        : null;

    return {
      lessonId: params.lessonId,
      videoId: params.videoId,
      provider,
      providerLabel,
      protectionLevel: buildResult.protectionLevel,
      playbackMode: buildResult.playbackMode,
      embedUrl: buildResult.embedUrl,
      playbackToken: token,
      expiresAt,
      ttlSeconds,
      controls: {
        customControlsRequired: buildResult.customControlsRequired,
        disableDownload: buildResult.disableDownload,
        disableContextMenu: buildResult.disableContextMenu,
        sandbox: buildResult.sandbox,
      },
      watermark,
      ...(buildResult.providerNotice
        ? { providerNotice: buildResult.providerNotice }
        : {}),
    };
  }
}
