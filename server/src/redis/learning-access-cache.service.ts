import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from './redis.service';

export interface CachedPlaybackAuthzDecision {
  authorized: boolean;
  statusCode?: 403 | 404;
  reason?: string;
  lessonId: string;
  moduleId?: string;
  videoId?: string;
  /**
   * Server-side only video source URL resolved at authorization time.
   * NEVER returned directly to students; passed only into VideoProviderRegistry
   * to generate short-lived signed playback sessions.
   */
  sourceUrl?: string;
  cachedAt: number;
}

export interface AccessEpochSnapshot {
  globalVersion: number;
  studentVersion: number;
}

interface MemoryEntry {
  decision: CachedPlaybackAuthzDecision;
  expiresAt: number;
}

const DEFAULT_CACHE_TTL_SECONDS = 120;
const MAX_MEMORY_ENTRIES = 5_000;
const MAX_STUDENT_EPOCH_ENTRIES = 20_000;
const CLEANUP_INTERVAL_MS = 60_000;
const EPOCH_REDIS_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

const GLOBAL_EPOCH_KEY = 'wise:learning:authz:v:global';
const studentEpochKey = (studentId: string) =>
  `wise:learning:authz:v:student:${studentId}`;
const decisionCacheKey = (
  globalVer: number,
  studentVer: number,
  studentId: string,
  lessonId: string,
  videoKey: string,
) =>
  `wise:learning:authz:d:${globalVer}:${studentVer}:${studentId}:${lessonId}:${videoKey}`;

/**
 * Redis-backed (with bounded in-memory fallback) authorization decision cache
 * for Learning Library video playback.
 *
 * Uses O(1) version epoch counters (`global` and per-`studentId`) so that any
 * access grant, revocation, group membership change, or lesson progression
 * immediately invalidates cached decisions across all backend instances without
 * expensive key scans or stale permission windows.
 */
@Injectable()
export class LearningAccessCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(LearningAccessCacheService.name);
  private readonly memoryEntries = new Map<string, MemoryEntry>();
  private readonly studentEpochs = new Map<string, number>();
  private globalEpoch = 0;
  private readonly ttlSeconds: number;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    const configuredTtl =
      this.configService?.get<number>('VIDEO_AUTHZ_CACHE_TTL_SECONDS') ??
      (process.env.VIDEO_AUTHZ_CACHE_TTL_SECONDS
        ? Number(process.env.VIDEO_AUTHZ_CACHE_TTL_SECONDS)
        : DEFAULT_CACHE_TTL_SECONDS);
    this.ttlSeconds = Number.isFinite(configuredTtl)
      ? Math.min(600, Math.max(5, Math.floor(configuredTtl)))
      : DEFAULT_CACHE_TTL_SECONDS;

    this.cleanupTimer = setInterval(() => {
      this.pruneExpiredMemoryEntries();
    }, CLEANUP_INTERVAL_MS);
    this.cleanupTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.memoryEntries.clear();
    this.studentEpochs.clear();
  }

  private getReadyRedis() {
    const client = this.redisService?.getClient?.() ?? null;
    if (client && client.status === 'ready') {
      return client;
    }
    return null;
  }

  private getMemoryEpochSnapshot(studentId: string): AccessEpochSnapshot {
    return {
      globalVersion: this.globalEpoch,
      studentVersion: this.studentEpochs.get(studentId) ?? 0,
    };
  }

  async getEpochSnapshot(studentId: string): Promise<AccessEpochSnapshot> {
    const redis = this.getReadyRedis();
    if (redis) {
      try {
        const [rawGlobal, rawStudent] = await redis.mget(
          GLOBAL_EPOCH_KEY,
          studentEpochKey(studentId),
        );
        return {
          globalVersion: Number(rawGlobal ?? 0) || 0,
          studentVersion: Number(rawStudent ?? 0) || 0,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Redis epoch lookup failed; bypassing cache: ${msg}`);
      }
    }
    return this.getMemoryEpochSnapshot(studentId);
  }

  async getDecision(
    studentId: string,
    lessonId: string,
    videoKey: string,
  ): Promise<{
    decision: CachedPlaybackAuthzDecision | null;
    epoch: AccessEpochSnapshot;
  }> {
    const normalizedVideoKey = videoKey || 'default';
    const redis = this.getReadyRedis();

    if (redis) {
      try {
        // Single-roundtrip atomic Lua lookup: reads both epochs (default 0 so first INCR -> 1 always invalidates)
        const lua = `
          local gv = redis.call('GET', KEYS[1]) or '0'
          local sv = redis.call('GET', KEYS[2]) or '0'
          local dkey = 'wise:learning:authz:d:' .. gv .. ':' .. sv .. ':' .. ARGV[1] .. ':' .. ARGV[2] .. ':' .. ARGV[3]
          local val = redis.call('GET', dkey)
          return {gv, sv, val}
        `;
        const res = (await redis.eval(
          lua,
          2,
          GLOBAL_EPOCH_KEY,
          studentEpochKey(studentId),
          studentId,
          lessonId,
          normalizedVideoKey,
        )) as [string, string, string | null];

        const epoch: AccessEpochSnapshot = {
          globalVersion: Number(res?.[0] ?? 0) || 0,
          studentVersion: Number(res?.[1] ?? 0) || 0,
        };
        const raw = res?.[2];
        if (!raw) {
          return { decision: null, epoch };
        }
        return {
          decision: JSON.parse(raw) as CachedPlaybackAuthzDecision,
          epoch,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Redis authz cache get failed; falling back to DB: ${msg}`);
        return {
          decision: null,
          epoch: this.getMemoryEpochSnapshot(studentId),
        };
      }
    }

    const epoch = this.getMemoryEpochSnapshot(studentId);
    const key = decisionCacheKey(
      epoch.globalVersion,
      epoch.studentVersion,
      studentId,
      lessonId,
      normalizedVideoKey,
    );
    const entry = this.memoryEntries.get(key);
    if (!entry) {
      return { decision: null, epoch };
    }
    if (entry.expiresAt <= Date.now()) {
      this.memoryEntries.delete(key);
      return { decision: null, epoch };
    }
    return { decision: entry.decision, epoch };
  }

  async setDecision(
    studentId: string,
    lessonId: string,
    videoKey: string,
    decision: CachedPlaybackAuthzDecision,
    epochSnapshot: AccessEpochSnapshot,
  ): Promise<void> {
    const normalizedVideoKey = videoKey || 'default';
    const redis = this.getReadyRedis();

    if (redis) {
      try {
        // Race-safe conditional write: only cache if neither global nor student epoch changed during DB query
        const lua = `
          local gv = tonumber(redis.call('GET', KEYS[1]) or '0')
          local sv = tonumber(redis.call('GET', KEYS[2]) or '0')
          if gv ~= tonumber(ARGV[1]) or sv ~= tonumber(ARGV[2]) then
            return 0
          end
          redis.call('SET', KEYS[3], ARGV[3], 'EX', tonumber(ARGV[4]))
          return 1
        `;
        const key = decisionCacheKey(
          epochSnapshot.globalVersion,
          epochSnapshot.studentVersion,
          studentId,
          lessonId,
          normalizedVideoKey,
        );
        await redis.eval(
          lua,
          3,
          GLOBAL_EPOCH_KEY,
          studentEpochKey(studentId),
          key,
          String(epochSnapshot.globalVersion),
          String(epochSnapshot.studentVersion),
          JSON.stringify(decision),
          String(this.ttlSeconds),
        );
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Redis authz cache set failed: ${msg}`);
        return;
      }
    }

    const currentEpoch = this.getMemoryEpochSnapshot(studentId);
    if (
      currentEpoch.globalVersion !== epochSnapshot.globalVersion ||
      currentEpoch.studentVersion !== epochSnapshot.studentVersion
    ) {
      // Access changed while DB authorization was in flight; do not store stale decision
      return;
    }

    if (this.memoryEntries.size >= MAX_MEMORY_ENTRIES) {
      this.pruneExpiredMemoryEntries();
      while (this.memoryEntries.size >= MAX_MEMORY_ENTRIES) {
        const oldestKey = this.memoryEntries.keys().next().value;
        if (!oldestKey) break;
        this.memoryEntries.delete(oldestKey);
      }
    }

    const key = decisionCacheKey(
      epochSnapshot.globalVersion,
      epochSnapshot.studentVersion,
      studentId,
      lessonId,
      normalizedVideoKey,
    );
    this.memoryEntries.set(key, {
      decision,
      expiresAt: Date.now() + this.ttlSeconds * 1000,
    });
  }

  async invalidateStudentAccess(studentId: string | null | undefined): Promise<void> {
    if (!studentId) return;
    await this.invalidateStudentsAccess([studentId]);
  }

  async invalidateStudentsAccess(studentIds: Array<string | null | undefined>): Promise<void> {
    const unique = Array.from(
      new Set(studentIds.filter((id): id is string => Boolean(id))),
    );
    if (unique.length === 0) return;

    for (const sid of unique) {
      if (
        !this.studentEpochs.has(sid) &&
        this.studentEpochs.size >= MAX_STUDENT_EPOCH_ENTRIES
      ) {
        const oldest = this.studentEpochs.keys().next().value;
        if (oldest) this.studentEpochs.delete(oldest);
      }
      this.studentEpochs.set(sid, (this.studentEpochs.get(sid) ?? 0) + 1);
    }

    const redis = this.getReadyRedis();
    if (redis) {
      try {
        const pipeline = redis.pipeline();
        for (const sid of unique) {
          const k = studentEpochKey(sid);
          pipeline.incr(k);
          pipeline.expire(k, EPOCH_REDIS_TTL_SECONDS);
        }
        await pipeline.exec();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Redis student access invalidation failed: ${msg}`);
      }
    }
  }

  async invalidateGlobalAccess(): Promise<void> {
    this.globalEpoch += 1;
    this.memoryEntries.clear();

    const redis = this.getReadyRedis();
    if (redis) {
      try {
        await redis.incr(GLOBAL_EPOCH_KEY);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Redis global access invalidation failed: ${msg}`);
      }
    }
  }

  pruneExpiredMemoryEntries(now = Date.now()): number {
    let removed = 0;
    for (const [key, entry] of this.memoryEntries.entries()) {
      if (entry.expiresAt <= now) {
        this.memoryEntries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }
}
