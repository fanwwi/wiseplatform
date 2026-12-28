import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

interface CachedHealthSnapshot {
  checkedAt: number;
  healthy: boolean;
  dbConnected: boolean;
  redisEnabled: boolean;
  redisConnected: boolean;
}

const HEALTH_CACHE_TTL_MS = 5_000;

@ApiTags('Health')
@Controller('health')
export class HealthController {
  private lastSnapshot: CachedHealthSnapshot | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Check API, PostgreSQL, and Redis health status' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  @ApiResponse({ status: 503, description: 'Database dependency is unavailable' })
  async check(@Res() res: Response): Promise<void> {
    const now = Date.now();
    if (!this.lastSnapshot || now - this.lastSnapshot.checkedAt >= HEALTH_CACHE_TTL_MS) {
      const [dbHealth, redisHealth] = await Promise.all([
        this.prisma.isHealthy(),
        this.redis.isHealthy(),
      ]);
      this.lastSnapshot = {
        checkedAt: now,
        healthy: dbHealth.connected,
        dbConnected: dbHealth.connected,
        redisEnabled: redisHealth.enabled,
        redisConnected: redisHealth.connected,
      };
    }

    const snap = this.lastSnapshot;
    const isProduction =
      (process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

    res.status(snap.healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).json({
      status: snap.healthy ? 'ok' : 'degraded',
      service: 'wise-backend',
      timestamp: new Date().toISOString(),
      ...(isProduction
        ? {}
        : {
            dependencies: {
              database: {
                status: snap.dbConnected ? 'up' : 'down',
              },
              redis: {
                enabled: snap.redisEnabled,
                status: !snap.redisEnabled
                  ? 'standby'
                  : snap.redisConnected
                    ? 'up'
                    : 'down',
              },
            },
          }),
    });
  }
}
