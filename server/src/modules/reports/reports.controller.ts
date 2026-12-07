import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { AUTH_COOKIE_NAMES } from '../auth/auth.constants';
import { ReportsAnalyticsQueryDto } from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Unauthorized' })
@ApiResponse({ status: 403, description: 'Forbidden — Admin only' })
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('overview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get platform analytics overview (Admin only)' })
  getOverview() {
    return this.reportsService.getPlatformOverview();
  }

  @Get('analytics')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Get full PostgreSQL-aggregated platform analytics with filters (Admin only)',
  })
  getAnalytics(@Query() query: ReportsAnalyticsQueryDto) {
    return this.reportsService.getAnalytics(query);
  }

  @Get('export')
  @Roles(UserRole.ADMIN)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="wise-platform-report.csv"',
  )
  @ApiOperation({
    summary: 'Export filtered cohort analytics report as CSV (Admin only)',
  })
  exportCsv(@Query() query: ReportsAnalyticsQueryDto) {
    return this.reportsService.exportCsv(query);
  }
}
