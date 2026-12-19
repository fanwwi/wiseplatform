import {
  ParsedVideoAsset,
  VideoPlaybackBuildContext,
  VideoPlaybackBuildResult,
  VideoProviderAdapter,
} from './video-provider.types';

const SAFE_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation';

/**
 * Privacy-hardened Loom embed adapter.
 * Hides owner, share button, title, and top bar using Loom's official embed parameters.
 */
export class LoomVideoProvider implements VideoProviderAdapter {
  readonly type = 'loom' as const;
  readonly label = 'Loom';

  parse(rawUrl: string): ParsedVideoAsset | null {
    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      if (host !== 'loom.com' && !host.endsWith('.loom.com')) {
        return null;
      }

      const match = parsed.pathname.match(
        /\/(?:share|embed)\/([a-zA-Z0-9]{8,64})/,
      );
      if (!match?.[1]) {
        return null;
      }

      return {
        provider: this.type,
        providerLabel: this.label,
        assetId: match[1],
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
    if (!videoId || !/^[a-zA-Z0-9]{8,64}$/.test(videoId)) {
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
      hide_owner: 'true',
      hide_share: 'true',
      hide_title: 'true',
      hideEmbedTopBar: 'true',
    });

    return {
      playbackMode: 'PRIVACY_EMBED',
      embedUrl: `https://www.loom.com/embed/${videoId}?${params.toString()}`,
      customControlsRequired: false,
      sandbox: SAFE_IFRAME_SANDBOX,
      disableDownload: true,
      disableContextMenu: true,
      protectionLevel: 'PRIVACY_ENHANCED_EMBED',
      supportsSignedTokens: false,
      supportsDomainRestriction: false,
    };
  }
}
