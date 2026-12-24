import {
  ParsedVideoAsset,
  VideoPlaybackBuildContext,
  VideoPlaybackBuildResult,
  VideoProviderAdapter,
} from './video-provider.types';

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{6,32}$/;
const SAFE_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation';

/**
 * Privacy-hardened YouTube embed adapter (legacy/migration mode).
 *
 * Uses YouTube's official privacy-enhanced domain (`youtube-nocookie.com`) and
 * IFrame Player API controls (`controls=0`, `rel=0`, `iv_load_policy=3`, `fs=0`,
 * `disablekb=1`, `enablejsapi=1`, `cc_load_policy=0`) paired with WISE custom
 * player controls and a navigation-locked iframe sandbox (no `allow-popups` /
 * `allow-top-navigation`).
 *
 * Caption limitation: `cc_load_policy=0` instructs YouTube not to force captions on
 * by default, and `SecureVideoPlayer` additionally sends IFrame Player API commands
 * (`setOption("captions", "track", {})` and `unloadModule("captions")`) when ready.
 * However, YouTube controls caption behavior internally and does not strictly guarantee
 * that captions are disabled under every viewer account or browser preference.
 *
 * Security transparency: YouTube embeds cannot completely prevent a technical user
 * from inspecting iframe network traffic to discover the underlying YouTube video ID.
 * Migrate sensitive private lessons to Cloudflare Stream (`SIGNED_PRIVATE`).
 */
export class YouTubeVideoProvider implements VideoProviderAdapter {
  readonly type = 'youtube' as const;
  readonly label = 'YouTube';

  parse(rawUrl: string): ParsedVideoAsset | null {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      let videoId: string | null = null;

      if (
        host === 'youtube.com' ||
        host.endsWith('.youtube.com') ||
        host === 'youtube-nocookie.com' ||
        host.endsWith('.youtube-nocookie.com')
      ) {
        videoId = parsed.searchParams.get('v');
        if (!videoId) {
          const parts = parsed.pathname.split('/').filter(Boolean);
          if (
            (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') &&
            parts[1]
          ) {
            videoId = parts[1];
          }
        }
      } else if (host === 'youtu.be') {
        videoId = parsed.pathname.replace(/^\//, '').split('/')[0] ?? null;
      } else {
        return null;
      }

      if (!videoId || !YOUTUBE_ID_REGEX.test(videoId)) {
        return null;
      }

      return {
        provider: this.type,
        providerLabel: this.label,
        assetId: videoId,
        protectionLevel: 'PRIVACY_ENHANCED_EMBED',
        supportsSignedTokens: false,
        supportsDomainRestriction: false,
        migrationRecommended: true,
      };
    } catch {
      return null;
    }
  }

  buildPlayback(ctx: VideoPlaybackBuildContext): VideoPlaybackBuildResult {
    const videoId = ctx.asset.assetId;
    if (!videoId || !YOUTUBE_ID_REGEX.test(videoId)) {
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

    const params = new URLSearchParams({
      enablejsapi: '1',
      controls: '0',
      rel: '0',
      iv_load_policy: '3',
      fs: '0',
      disablekb: '1',
      playsinline: '1',
      cc_load_policy: '0',
    });

    if (ctx.clientOrigin && /^https?:\/\/[^/\s]+$/i.test(ctx.clientOrigin)) {
      params.set('origin', ctx.clientOrigin);
    }

    return {
      playbackMode: 'PRIVACY_EMBED',
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`,
      customControlsRequired: true,
      sandbox: SAFE_IFRAME_SANDBOX,
      disableDownload: true,
      disableContextMenu: true,
      protectionLevel: 'PRIVACY_ENHANCED_EMBED',
      supportsSignedTokens: false,
      supportsDomainRestriction: false,
      providerNotice:
        ctx.viewerRole !== 'STUDENT'
          ? 'YouTube embeds use privacy-enhanced playback without external UI controls, but cannot fully conceal the video ID at the network layer. Migrate to Cloudflare Stream for signed private playback.'
          : undefined,
    };
  }
}
