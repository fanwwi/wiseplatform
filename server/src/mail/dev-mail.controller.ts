import {
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { AUTH_COOKIE_NAMES } from '../modules/auth/auth.constants';
import { DevMailboxGuard } from './dev-mailbox.guard';
import {
  DevMailboxLatestQueryDto,
  DevMailboxQueryDto,
} from './dto/dev-mailbox-query.dto';
import { MemoryMailProvider, StoredEmail } from './memory-mail.provider';

export interface DevMailboxEmailResponse {
  messageId: string;
  to: string;
  subject: string;
  templateName: string | null;
  activationUrl: string | null;
  text: string;
  html: string;
  sentAt: string;
}

function serializeStoredEmail(email: StoredEmail): DevMailboxEmailResponse {
  return {
    messageId: email.messageId,
    to: email.to,
    subject: email.subject,
    templateName: email.templateName ?? null,
    activationUrl: email.activationUrl ?? null,
    text: email.text,
    html: email.html,
    sentAt: email.sentAt.toISOString(),
  };
}

/**
 * Development/Test-only mailbox inspection controller.
 * Strictly disabled in production both at module registration time and by DevMailboxGuard.
 * Restricted to authenticated ADMIN users only.
 */
@ApiTags('Dev Mailbox (Development Only)')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@Controller('dev/mailbox')
@Roles(UserRole.ADMIN)
@UseGuards(DevMailboxGuard)
export class DevMailController {
  constructor(private readonly memoryMailProvider: MemoryMailProvider) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Inspect captured in-memory test emails (Development/Test only, Admin only, strictly disabled in production)',
  })
  @ApiResponse({ status: 200, description: 'Captured in-memory emails (newest first)' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  @ApiResponse({ status: 404, description: 'Disabled in production or when memory mailbox is inactive' })
  listEmails(@Query() query: DevMailboxQueryDto) {
    const emails = this.memoryMailProvider
      .listEmails({
        to: query.to,
        templateName: query.templateName,
        limit: query.limit,
      })
      .map(serializeStoredEmail);

    return {
      provider: this.memoryMailProvider.providerName,
      count: emails.length,
      emails,
    };
  }

  @Get('latest')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Retrieve the most recent captured in-memory test email (Development/Test only, Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Latest matching captured email' })
  @ApiResponse({ status: 404, description: 'No matching email found or mailbox disabled' })
  getLatestEmail(@Query() query: DevMailboxLatestQueryDto) {
    const latest = this.memoryMailProvider.getLatestEmail({
      to: query.to,
      templateName: query.templateName,
    });

    if (!latest) {
      throw new NotFoundException('No captured email found matching the filter.');
    }

    return serializeStoredEmail(latest);
  }

  @Delete()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Clear all captured in-memory test emails (Development/Test only, Admin only)',
  })
  @ApiResponse({ status: 200, description: 'In-memory mailbox cleared' })
  clearMailbox() {
    this.memoryMailProvider.clear();
    return { cleared: true };
  }
}
