import { DynamicModule, Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BackgroundEventService } from './background-event.service';
import { LearningAccessCacheService } from './learning-access-cache.service';
import { SecurityRateLimiter } from '../common/security/security-rate-limiter.service';
import { WISE_QUEUES } from './redis.constants';
import { RedisService } from './redis.service';

@Global()
@Module({})
export class RedisModule {
  static forRoot(): DynamicModule {
    const redisEnabled =
      String(process.env.REDIS_ENABLED || 'false').toLowerCase() === 'true';

    const bullImports = redisEnabled
      ? [
          BullModule.forRootAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => {
              const redisUrl = configService.get<string>('REDIS_URL')?.trim();
              if (redisUrl) {
                const parsed = new URL(redisUrl);
                const parsedDb = parsed.pathname?.replace('/', '');
                return {
                  connection: {
                    host: parsed.hostname || 'localhost',
                    port: Number(parsed.port || 6379),
                    username: parsed.username
                      ? decodeURIComponent(parsed.username)
                      : undefined,
                    password: parsed.password
                      ? decodeURIComponent(parsed.password)
                      : undefined,
                    db: parsedDb ? Number(parsedDb) || 0 : 0,
                    tls: parsed.protocol === 'rediss:' ? {} : undefined,
                  },
                  defaultJobOptions: {
                    attempts: 3,
                    backoff: {
                      type: 'exponential',
                      delay: 2000,
                    },
                    removeOnComplete: 500,
                    removeOnFail: 1000,
                  },
                };
              }
              const password = configService.get<string>('REDIS_PASSWORD');
              return {
                connection: {
                  host: configService.get<string>('REDIS_HOST', 'localhost'),
                  port: configService.get<number>('REDIS_PORT', 6379),
                  password: password && password.length > 0 ? password : undefined,
                  db: configService.get<number>('REDIS_DB', 0),
                },
                defaultJobOptions: {
                  attempts: 3,
                  backoff: {
                    type: 'exponential',
                    delay: 2000,
                  },
                  removeOnComplete: 500,
                  removeOnFail: 1000,
                },
              };
            },
          }),
          BullModule.registerQueue(
            { name: WISE_QUEUES.NOTIFICATIONS },
            { name: WISE_QUEUES.DEADLINE_REMINDERS },
            { name: WISE_QUEUES.OVERDUE_ESCALATION },
            { name: WISE_QUEUES.REPORTS },
            { name: WISE_QUEUES.CALENDAR_SYNC },
          ),
        ]
      : [];

    return {
      module: RedisModule,
      imports: bullImports,
      providers: [
        RedisService,
        BackgroundEventService,
        SecurityRateLimiter,
        LearningAccessCacheService,
      ],
      exports: [
        RedisService,
        BackgroundEventService,
        SecurityRateLimiter,
        LearningAccessCacheService,
        ...bullImports,
      ],
    };
  }
}
