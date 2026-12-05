import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailProviderType } from '../config/env.validation';
import { ConsoleMailProvider } from './console-mail.provider';
import { MAIL_PROVIDER_TOKEN, MailProvider } from './mail.interface';
import { MailService } from './mail.service';
import { InMemoryMailProvider } from './memory-mail.provider';
import { SmtpMailProvider } from './smtp-mail.provider';

@Global()
@Module({
  providers: [
    ConsoleMailProvider,
    SmtpMailProvider,
    InMemoryMailProvider,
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
        const selected = configService.get<MailProviderType>(
          'MAIL_PROVIDER',
          MailProviderType.Console,
        );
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
