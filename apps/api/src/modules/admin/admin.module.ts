import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CareTeamModule } from '../care-team/care-team.module.js';
import { AdminController } from './http/admin.controller.js';

@Module({
  imports: [AuthModule, CareTeamModule],
  controllers: [AdminController],
})
export class AdminModule {}
