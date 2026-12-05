import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MailProviderType,
  NodeEnvironment,
} from '../config/env.validation';
import { ConsoleMailProvider } from './console-mail.provider';
import { DevMailController } from './dev-mail.controller';
import { DevMailboxGuard } from './dev-mailbox.guard';
import { MAIL_PROVIDER_TOKEN, MailProvider } from './mail.interface';
import { MailService } from './mail.service';
import { InMemoryMailProvider } from './memory-mail.provider';
import { SmtpMailProvider } from './smtp-mail.provider';

const devControllers =
  process.env.NODE_ENV === NodeEnvironment.Production
    ? []
    : [DevMailController];

@Global()
@Module({
  controllers: devControllers,
  providers: [
    ConsoleMailProvider,
    SmtpMailProvider,
    InMemoryMailProvider,
    DevMailboxGuard,
    {
      provide: MAIL_PROVIDER_TOKEN,
      inject: [
        ConfigService,
        ConsoleMailProvider,
        SmtpMailProvider,
        InMemoryMailProvider,
      ],
      useFactory: (
        configService: ConfigService,
        consoleProvider: ConsoleMailProvider,
        smtpProvider: SmtpMailProvider,
        memoryProvider: InMemoryMailProvider,
      ): MailProvider => {
        const nodeEnv = configService.get<NodeEnvironment>(
          'NODE_ENV',
          NodeEnvironment.Development,
        );
        const selected = configService.get<MailProviderType>(
          'MAIL_PROVIDER',
          MailProviderType.Console,
        );

        if (
          nodeEnv === NodeEnvironment.Production &&
          selected === MailProviderType.Memory
        ) {
          throw new Error(
            'MemoryMailProvider is strictly disabled in production.',
          );
        }

        if (selected === MailProviderType.Smtp) return smtpProvider;
        if (selected === MailProviderType.Memory) return memoryProvider;
        return consoleProvider;
      },
    },
    MailService,
  ],
  exports: [
    MailService,
    MAIL_PROVIDER_TOKEN,
    InMemoryMailProvider,
  ],
})
export class MailModule {}
