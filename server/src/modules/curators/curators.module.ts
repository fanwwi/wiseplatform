import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CuratorsController } from './curators.controller';
import { CuratorsService } from './curators.service';

@Module({
  imports: [AuthModule, forwardRef(() => NotificationsModule)],
  controllers: [CuratorsController],
  providers: [CuratorsService],
  exports: [CuratorsService],
})
export class CuratorsModule {}
