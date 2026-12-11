import { SetMetadata } from '@nestjs/common';

export const ALLOW_PENDING_CURATOR_KEY = 'allowPendingCurator';

/**
 * Marks endpoints that a Curator with PENDING activation status is permitted to call
 * (strictly limited to reading own auth profile, activating profile, preferences, and logout).
 */
export const AllowPendingCurator = () =>
  SetMetadata(ALLOW_PENDING_CURATOR_KEY, true);
