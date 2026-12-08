import { DynamicModule, Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BackgroundEventService } from './background-event.service';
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
          ),
        ]
      : [];

    return {
      module: RedisModule,
      imports: bullImports,
      providers: [RedisService, BackgroundEventService, SecurityRateLimiter],
      exports: [RedisService, BackgroundEventService, SecurityRateLimiter, ...bullImports],
    };
  }
}
