import {
  CanActivate,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MailProviderType,
  NodeEnvironment,
} from '../config/env.validation';

/**
 * Restricts access to the in-memory development mailbox inspection endpoints.
 * Strictly disabled in production (returns 404 Not Found).
 * Only enabled in development or test environments when MAIL_PROVIDER=memory
 * and DEV_MAILBOX_ENABLED=true.
 */
@Injectable()
export class DevMailboxGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(): boolean {
    const nodeEnv = this.configService.get<NodeEnvironment>(
      'NODE_ENV',
      NodeEnvironment.Production,
    );
    const devMailboxEnabled = this.configService.get<boolean>(
      'DEV_MAILBOX_ENABLED',
      false,
    );
    const mailProvider = this.configService.get<MailProviderType>(
      'MAIL_PROVIDER',
      MailProviderType.Console,
    );

    const isAllowedEnv =
      nodeEnv === NodeEnvironment.Development ||
      nodeEnv === NodeEnvironment.Test;

    if (
      nodeEnv === NodeEnvironment.Production ||
      !isAllowedEnv ||
      devMailboxEnabled !== true ||
      mailProvider !== MailProviderType.Memory
    ) {
      throw new NotFoundException('Not Found');
    }

    return true;
  }
}
