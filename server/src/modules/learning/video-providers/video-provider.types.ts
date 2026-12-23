export type VideoProviderType =
  | 'cloudflare_stream'
  | 'youtube'
  | 'vimeo'
  | 'loom'
  | 'external';

export type VideoProtectionLevel =
  | 'SIGNED_PRIVATE'
  | 'PRIVACY_ENHANCED_EMBED'
  | 'UNPROTECTED_EXTERNAL';

export type VideoPlaybackMode =
  | 'SIGNED_EMBED'
  | 'PRIVACY_EMBED'
  | 'UNSUPPORTED';

export interface ParsedVideoAsset {
  provider: VideoProviderType;
  providerLabel: string;
  assetId: string | null;
  customerHost?: string | null;
  privacyHash?: string | null;
  protectionLevel: VideoProtectionLevel;
  supportsSignedTokens: boolean;
  supportsDomainRestriction: boolean;
  migrationRecommended: boolean;
}

export interface VideoPlaybackBuildContext {
  asset: ParsedVideoAsset;
  ttlSeconds: number;
  clientOrigin: string | null;
  viewerRole: 'STUDENT' | 'ADMIN' | 'CURATOR' | 'MENTOR';
}

export interface VideoPlaybackBuildResult {
  playbackMode: VideoPlaybackMode;
  embedUrl: string | null;
  customControlsRequired: boolean;
  sandbox: string;
  disableDownload: boolean;
  disableContextMenu: boolean;
  /**
   * Honest, provider-accurate security metadata (never claims YouTube hides source URLs completely).
   */
  protectionLevel: VideoProtectionLevel;
  supportsSignedTokens: boolean;
  supportsDomainRestriction: boolean;
  providerNotice?: string;
}

export interface VideoProviderAdapter {
  readonly type: VideoProviderType;
  readonly label: string;
  parse(rawUrl: string): ParsedVideoAsset | null;
  buildPlayback(ctx: VideoPlaybackBuildContext): VideoPlaybackBuildResult;
}

export interface VideoWatermarkPayload {
  enabled: boolean;
  text: string;
  subtext?: string;
}

export interface PlaybackSubtitleTrackSummary {
  id: string;
  lessonId: string;
  videoId: string | null;
  languageCode: string;
  languageLabel: string;
  sourceFormat: string;
  originalFileName: string | null;
  isDefault: boolean;
  updatedAt: string;
}

export interface PlaybackSessionResponse {
  lessonId: string;
  videoId: string;
  provider: VideoProviderType;
  providerLabel: string;
  protectionLevel: VideoProtectionLevel;
  playbackMode: VideoPlaybackMode;
  embedUrl: string | null;
  playbackToken: string;
  expiresAt: string;
  ttlSeconds: number;
  controls: {
    customControlsRequired: boolean;
    disableDownload: boolean;
    disableContextMenu: boolean;
    sandbox: string;
  };
  watermark: VideoWatermarkPayload | null;
  subtitles?: PlaybackSubtitleTrackSummary[];
  providerNotice?: string;
}

export interface VideoSecuritySummary {
  provider: VideoProviderType;
  providerLabel: string;
  protectionLevel: VideoProtectionLevel;
  supportsSignedTokens: boolean;
  migrationRecommended: boolean;
}
