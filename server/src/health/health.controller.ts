import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Check API, PostgreSQL, and Redis health status' })
  @ApiResponse({ status: 200, description: 'Service is healthy' })
  @ApiResponse({ status: 503, description: 'Database dependency is unavailable' })
  async check(@Res() res: Response): Promise<void> {
    const [dbHealth, redisHealth] = await Promise.all([
      this.prisma.isHealthy(),
      this.redis.isHealthy(),
    ]);

    const healthy = dbHealth.connected;

    res.status(healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).json({
      status: healthy ? 'ok' : 'degraded',
      service: 'wise-backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      dependencies: {
        database: {
          status: dbHealth.connected ? 'up' : 'down',
          latencyMs: dbHealth.latencyMs,
        },
        redis: {
          enabled: redisHealth.enabled,
          status: !redisHealth.enabled
            ? 'standby'
            : redisHealth.connected
              ? 'up'
              : 'down',
          ...(redisHealth.latencyMs !== undefined
            ? { latencyMs: redisHealth.latencyMs }
            : {}),
        },
      },
    });
  }
}
