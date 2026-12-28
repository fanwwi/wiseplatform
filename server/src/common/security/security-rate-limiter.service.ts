import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';

export interface RateLimitDecision {
  allowed: boolean;
  count: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketRecord {
  timestamps: number[];
  expiresAt: number;
}

const DEFAULT_MAX_IN_MEMORY_BUCKETS = 10_000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Bounded sliding-window rate limiter with optional Redis backing when REDIS_ENABLED=true.
 * Prevents unbounded Map memory growth while preserving single-node and multi-node availability.
 */
@Injectable()
export class SecurityRateLimiter implements OnModuleDestroy {
  private readonly logger = new Logger(SecurityRateLimiter.name);
  private readonly buckets = new Map<string, BucketRecord>();
  private readonly maxEntries = DEFAULT_MAX_IN_MEMORY_BUCKETS;
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(private readonly redisService?: RedisService) {
    this.cleanupTimer = setInterval(() => {
      this.pruneExpired();
    }, CLEANUP_INTERVAL_MS);
    this.cleanupTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.buckets.clear();
  }

  getInMemoryBucketCount(): number {
    return this.buckets.size;
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.expiresAt <= now) {
        this.buckets.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  async isBlocked(
    key: string,
    maxAttempts: number,
    windowMs: number,
    now = Date.now(),
  ): Promise<RateLimitDecision> {
    const redis = this.redisService?.getClient?.() ?? null;
    if (redis && redis.status === 'ready') {
      try {
        const redisKey = `wise:rl:${key}`;
        const [rawCount, rawTtl] = await Promise.all([
          redis.get(redisKey),
          redis.pttl(redisKey),
        ]);
        const count = Number(rawCount ?? 0);
        const ttlMs = rawTtl > 0 ? rawTtl : windowMs;
        const allowed = count < maxAttempts;
        return {
          allowed,
          count,
          remaining: Math.max(0, maxAttempts - count),
          retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Redis rate-limit check fallback to bounded memory for key "${key}": ${msg}`,
        );
      }
    }

    const existing = this.buckets.get(key);
    const recent = existing
      ? existing.timestamps.filter((ts) => now - ts < windowMs)
      : [];
    if (recent.length >= maxAttempts) {
      const oldestRecent = recent[0] ?? now;
      const retryAfterMs = Math.max(1000, windowMs - (now - oldestRecent));
      return {
        allowed: false,
        count: recent.length,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    return {
      allowed: true,
      count: recent.length,
      remaining: Math.max(0, maxAttempts - recent.length),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  async consume(
    key: string,
    maxAttempts: number,
    windowMs: number,
    now = Date.now(),
  ): Promise<RateLimitDecision> {
    const redis = this.redisService?.getClient?.() ?? null;
    if (redis && redis.status === 'ready') {
      try {
        return await this.consumeRedis(redis, key, maxAttempts, windowMs);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Redis rate-limit fallback to bounded memory for key "${key}": ${msg}`,
        );
      }
    }

    return this.consumeInMemory(key, maxAttempts, windowMs, now);
  }

  async reset(key: string): Promise<void> {
    this.buckets.delete(key);
    const redis = this.redisService?.getClient?.() ?? null;
    if (redis && redis.status === 'ready') {
      try {
        await redis.del(`wise:rl:${key}`);
      } catch {
        // Ignore transient Redis reset errors
      }
    }
  }

  private async consumeRedis(
    redis: NonNullable<ReturnType<RedisService['getClient']>>,
    key: string,
    maxAttempts: number,
    windowMs: number,
  ): Promise<RateLimitDecision> {
    const redisKey = `wise:rl:${key}`;
    // Atomic increment + initial expiry + PTTL guard avoids race windows on Redis nodes.
    const lua = `
      local count = redis.call('INCR', KEYS[1])
      if count == 1 then
        redis.call('PEXPIRE', KEYS[1], ARGV[1])
      end
      local ttl = redis.call('PTTL', KEYS[1])
      if ttl < 0 then
        redis.call('PEXPIRE', KEYS[1], ARGV[1])
        ttl = tonumber(ARGV[1])
      end
      return {count, ttl}
    `;
    const result = (await redis.eval(lua, 1, redisKey, String(windowMs))) as [
      number | string,
      number | string,
    ];
    const count = Number(result?.[0] ?? 1);
    const ttlMs = Number(result?.[1] ?? windowMs);

    const allowed = count <= maxAttempts;
    return {
      allowed,
      count,
      remaining: Math.max(0, maxAttempts - count),
      retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
    };
  }

  consumeInMemory(
    key: string,
    maxAttempts: number,
    windowMs: number,
    now = Date.now(),
  ): RateLimitDecision {
    if (this.buckets.size >= this.maxEntries && !this.buckets.has(key)) {
      this.pruneExpired(now);
      while (this.buckets.size >= this.maxEntries) {
        const oldestKey = this.buckets.keys().next().value;
        if (!oldestKey) break;
        this.buckets.delete(oldestKey);
      }
    }

    const existing = this.buckets.get(key);
    const recent = existing
      ? existing.timestamps.filter((ts) => now - ts < windowMs)
      : [];

    if (recent.length >= maxAttempts) {
      const oldestRecent = recent[0] ?? now;
      const retryAfterMs = Math.max(1000, windowMs - (now - oldestRecent));
      this.buckets.set(key, {
        timestamps: recent,
        expiresAt: now + windowMs,
      });
      return {
        allowed: false,
        count: recent.length,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    recent.push(now);
    // Refresh insertion order for FIFO/LRU-style eviction
    this.buckets.delete(key);
    this.buckets.set(key, {
      timestamps: recent,
      expiresAt: now + windowMs,
    });

    return {
      allowed: true,
      count: recent.length,
      remaining: Math.max(0, maxAttempts - recent.length),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }
}
