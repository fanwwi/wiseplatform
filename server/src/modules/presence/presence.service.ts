import {
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';

export type PresenceStatus = 'ONLINE' | 'RECENT' | 'OFFLINE' | 'NEVER';

export interface PresenceSnapshot {
  status: PresenceStatus;
  isOnline: boolean;
  lastSeenAt: string | null;
}

interface CachedPresenceEntry {
  lastSeenAtMs: number;
  lastDbSyncMs: number;
  loggedOutAtMs: number | null;
}

const REDIS_PRESENCE_PREFIX = 'wise:presence:online:';

@Injectable()
export class PresenceService {
  private readonly logger = new Logger(PresenceService.name);
  private readonly cache = new Map<string, CachedPresenceEntry>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly ownershipService: OwnershipService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  getOnlineTimeoutMs(): number {
    const seconds = this.configService.get<number>(
      'PRESENCE_ONLINE_TIMEOUT_SECONDS',
      180,
    );
    return Math.max(30, Number(seconds) || 180) * 1000;
  }

  getRecentTimeoutMs(): number {
    const seconds = this.configService.get<number>(
      'PRESENCE_RECENT_TIMEOUT_SECONDS',
      900,
    );
    return Math.max(60, Number(seconds) || 900) * 1000;
  }

  getDbSyncIntervalMs(): number {
    const seconds = this.configService.get<number>(
      'PRESENCE_DB_SYNC_INTERVAL_SECONDS',
      60,
    );
    return Math.max(15, Number(seconds) || 60) * 1000;
  }

  async recordHeartbeat(userId: string): Promise<PresenceSnapshot> {
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const prev = this.cache.get(userId);
    const syncIntervalMs = this.getDbSyncIntervalMs();
    const shouldSyncDb =
      !prev || nowMs - prev.lastDbSyncMs >= syncIntervalMs || prev.loggedOutAtMs !== null;

    this.cache.set(userId, {
      lastSeenAtMs: nowMs,
      lastDbSyncMs: shouldSyncDb ? nowMs : (prev?.lastDbSyncMs ?? 0),
      loggedOutAtMs: null,
    });

    const redisClient = this.redisService?.getClient();
    if (redisClient) {
      const ttlSeconds = Math.ceil(this.getOnlineTimeoutMs() / 1000);
      try {
        await redisClient.set(
          `${REDIS_PRESENCE_PREFIX}${userId}`,
          nowDate.toISOString(),
          'EX',
          ttlSeconds,
        );
      } catch (err) {
        this.logger.debug(
          `Redis presence write skipped for ${userId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (shouldSyncDb) {
      try {
        await this.prisma.user.update({
          where: { id: userId },
          data: { lastSeenAt: nowDate },
        });
      } catch (err) {
        this.logger.warn(
          `Failed to persist lastSeenAt for ${userId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return {
      status: 'ONLINE',
      isOnline: true,
      lastSeenAt: nowDate.toISOString(),
    };
  }

  async markOffline(userId: string): Promise<void> {
    const nowMs = Date.now();
    const prev = this.cache.get(userId);
    this.cache.set(userId, {
      lastSeenAtMs: prev?.lastSeenAtMs ?? nowMs,
      lastDbSyncMs: nowMs,
      loggedOutAtMs: nowMs,
    });

    const redisClient = this.redisService?.getClient();
    if (redisClient) {
      try {
        await redisClient.del(`${REDIS_PRESENCE_PREFIX}${userId}`);
      } catch (err) {
        this.logger.debug(
          `Redis presence delete skipped for ${userId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { lastSeenAt: new Date(prev?.lastSeenAtMs ?? nowMs) },
      });
    } catch {
      // Non-fatal on logout/offline beacon
    }
  }

  computePresence(
    userId: string,
    dbLastSeenAt: Date | string | null | undefined,
    redisTimestampIso?: string | null,
    nowMs: number = Date.now(),
  ): PresenceSnapshot {
    const onlineTimeoutMs = this.getOnlineTimeoutMs();
    const recentTimeoutMs = Math.max(onlineTimeoutMs, this.getRecentTimeoutMs());

    const cached = this.cache.get(userId);
    const dbMs = dbLastSeenAt ? new Date(dbLastSeenAt).getTime() : 0;
    const cacheMs = cached?.lastSeenAtMs ?? 0;
    const redisMs = redisTimestampIso ? new Date(redisTimestampIso).getTime() : 0;

    const effectiveMs = Math.max(
      Number.isFinite(dbMs) ? dbMs : 0,
      Number.isFinite(cacheMs) ? cacheMs : 0,
      Number.isFinite(redisMs) ? redisMs : 0,
    );

    if (!effectiveMs || effectiveMs <= 0) {
      return { status: 'NEVER', isOnline: false, lastSeenAt: null };
    }

    const explicitlyLoggedOut =
      cached?.loggedOutAtMs !== null &&
      cached?.loggedOutAtMs !== undefined &&
      cached.loggedOutAtMs >= effectiveMs;

    const ageMs = Math.max(0, nowMs - effectiveMs);

    if (!explicitlyLoggedOut && ageMs <= onlineTimeoutMs) {
      return {
        status: 'ONLINE',
        isOnline: true,
        lastSeenAt: new Date(effectiveMs).toISOString(),
      };
    }

    if (ageMs <= recentTimeoutMs) {
      return {
        status: 'RECENT',
        isOnline: false,
        lastSeenAt: new Date(effectiveMs).toISOString(),
      };
    }

    return {
      status: 'OFFLINE',
      isOnline: false,
      lastSeenAt: new Date(effectiveMs).toISOString(),
    };
  }

  async computePresenceMap(
    users: Array<{ id: string; lastSeenAt?: Date | string | null }>,
  ): Promise<Map<string, PresenceSnapshot>> {
    const result = new Map<string, PresenceSnapshot>();
    if (users.length === 0) return result;

    const uniqueUsers = Array.from(
      new Map(users.map((u) => [u.id, u])).values(),
    );

    const redisTimestamps = new Map<string, string | null>();
    const redisClient = this.redisService?.getClient();
    if (redisClient) {
      try {
        const keys = uniqueUsers.map((u) => `${REDIS_PRESENCE_PREFIX}${u.id}`);
        const values = await redisClient.mget(...keys);
        uniqueUsers.forEach((u, idx) => {
          redisTimestamps.set(u.id, values[idx] ?? null);
        });
      } catch {
        // Fall back safely to in-memory + DB timestamps
      }
    }

    const nowMs = Date.now();
    for (const user of uniqueUsers) {
      result.set(
        user.id,
        this.computePresence(
          user.id,
          user.lastSeenAt,
          redisTimestamps.get(user.id) ?? null,
          nowMs,
        ),
      );
    }
    return result;
  }

  async getAuthorizedStudentsPresence(actor: AuthenticatedUser) {
    if (
      actor.role !== UserRole.ADMIN &&
      actor.role !== UserRole.CURATOR &&
      actor.role !== UserRole.MENTOR
    ) {
      throw new ForbiddenException(
        'Students are not authorized to view presence information.',
      );
    }

    let studentIdsFilter: string[] | undefined;
    if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
      if (actor.role === UserRole.CURATOR && !actor.curatorProfileId) {
        return { items: [] };
      }
      if (actor.role === UserRole.MENTOR && !actor.mentorProfileId) {
        return { items: [] };
      }
      studentIdsFilter = await this.ownershipService.getAccessibleStudentIds(
        actor,
        false,
      );
      if (studentIdsFilter.length === 0) {
        return { items: [] };
      }
    }

    const students = await this.prisma.studentProfile.findMany({
      where: {
        archivedAt: null,
        ...(studentIdsFilter ? { id: { in: studentIdsFilter } } : {}),
      },
      select: {
        id: true,
        user: {
          select: { id: true, fullName: true, lastSeenAt: true },
        },
      },
    });

    const presenceMap = await this.computePresenceMap(
      students.map((s) => s.user),
    );

    return {
      items: students.map((s) => ({
        studentId: s.id,
        userId: s.user.id,
        fullName: s.user.fullName,
        presence: presenceMap.get(s.user.id) ?? {
          status: 'NEVER',
          isOnline: false,
          lastSeenAt: null,
        },
      })),
    };
  }

  async getAuthorizedCuratorsPresence(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Only Admin can view curator presence information.',
      );
    }

    const curators = await this.prisma.curatorProfile.findMany({
      where: { archivedAt: null },
      select: {
        id: true,
        status: true,
        user: {
          select: { id: true, fullName: true, lastSeenAt: true },
        },
      },
    });

    const presenceMap = await this.computePresenceMap(
      curators.map((c) => c.user),
    );

    return {
      items: curators.map((c) => ({
        curatorId: c.id,
        userId: c.user.id,
        fullName: c.user.fullName,
        status: c.status,
        presence: presenceMap.get(c.user.id) ?? {
          status: 'NEVER',
          isOnline: false,
          lastSeenAt: null,
        },
      })),
    };
  }
}
