import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface RedisHealthStatus {
  enabled: boolean;
  connected: boolean;
  latencyMs?: number;
}

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    this.enabled = this.configService.get<boolean>('REDIS_ENABLED', false);
  }

  getConnectionOptions(): {
    host: string;
    port: number;
    password?: string;
    db: number;
  } {
    const password = this.configService.get<string>('REDIS_PASSWORD');
    return {
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: this.configService.get<number>('REDIS_PORT', 6379),
      password: password && password.length > 0 ? password : undefined,
      db: this.configService.get<number>('REDIS_DB', 0),
    };
  }

  async onModuleInit(): Promise<void> {
    if (!this.enabled) {
      this.logger.log(
        'Redis integration is configured in standby mode (REDIS_ENABLED=false).',
      );
      return;
    }

    const redisUrl = this.configService.get<string>('REDIS_URL')?.trim();
    const options = this.getConnectionOptions();
    this.client = redisUrl
      ? new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 2,
        })
      : new Redis({
          ...options,
          lazyConnect: true,
          maxRetriesPerRequest: 2,
        });

    this.client.on('error', (err) => {
      this.logger.warn(`Redis client error: ${err.message}`);
    });

    try {
      await this.client.connect();
      this.logger.log(
        redisUrl
          ? 'Connected to Redis via REDIS_URL'
          : `Connected to Redis at ${options.host}:${options.port}`,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Unable to connect to Redis on startup: ${msg}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit().catch(() => this.client?.disconnect());
      this.client = null;
    }
  }

  getClient(): Redis | null {
    return this.client;
  }

  async isHealthy(): Promise<RedisHealthStatus> {
    if (!this.enabled) {
      return { enabled: false, connected: false };
    }

    if (!this.client) {
      return { enabled: true, connected: false };
    }

    const startedAt = Date.now();
    try {
      const pong = await this.client.ping();
      return {
        enabled: true,
        connected: pong === 'PONG',
        latencyMs: Date.now() - startedAt,
      };
    } catch {
      return {
        enabled: true,
        connected: false,
        latencyMs: Date.now() - startedAt,
      };
    }
  }
}
