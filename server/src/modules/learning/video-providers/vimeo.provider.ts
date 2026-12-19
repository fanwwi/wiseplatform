import {
  ParsedVideoAsset,
  VideoPlaybackBuildContext,
  VideoPlaybackBuildResult,
  VideoProviderAdapter,
} from './video-provider.types';

const SAFE_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation';

/**
 * Privacy-hardened Vimeo embed adapter.
 * Uses Vimeo player parameters to disable tracking (`dnt=1`), titles, bylines,
 * portraits, badges, PiP, and Vimeo logo links wherever allowed by the Vimeo plan.
 */
export class VimeoVideoProvider implements VideoProviderAdapter {
  readonly type = 'vimeo' as const;
  readonly label = 'Vimeo';

  parse(rawUrl: string): ParsedVideoAsset | null {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'vimeo.com' && !host.endsWith('.vimeo.com')) {
        return null;
      }

      const match = parsed.pathname.match(
        /\/(?:video\/)?(\d{4,20})(?:\/([a-zA-Z0-9]{6,32}))?/,
      );
      if (!match?.[1]) {
        return null;
      }

      const privacyHash = parsed.searchParams.get('h') || match[2] || null;
      return {
        provider: this.type,
        providerLabel: this.label,
        assetId: match[1],
        privacyHash:
          privacyHash && /^[a-zA-Z0-9]{6,32}$/.test(privacyHash)
            ? privacyHash
            : null,
        protectionLevel: 'PRIVACY_ENHANCED_EMBED',
        supportsSignedTokens: false,
        supportsDomainRestriction: true,
        migrationRecommended: true,
      };
    } catch {
      return null;
    }
  }

  buildPlayback(ctx: VideoPlaybackBuildContext): VideoPlaybackBuildResult {
    const videoId = ctx.asset.assetId;
    if (!videoId || !/^\d{4,20}$/.test(videoId)) {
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
      api: '1',
      dnt: '1',
      title: '0',
      byline: '0',
      portrait: '0',
      badge: '0',
      vimeo_logo: '0',
      pip: '0',
    });
    if (ctx.asset.privacyHash) {
      params.set('h', ctx.asset.privacyHash);
    }

    return {
      playbackMode: 'PRIVACY_EMBED',
      embedUrl: `https://player.vimeo.com/video/${videoId}?${params.toString()}`,
      customControlsRequired: false,
      sandbox: SAFE_IFRAME_SANDBOX,
      disableDownload: true,
      disableContextMenu: true,
      protectionLevel: 'PRIVACY_ENHANCED_EMBED',
      supportsSignedTokens: false,
      supportsDomainRestriction: true,
    };
  }
}
