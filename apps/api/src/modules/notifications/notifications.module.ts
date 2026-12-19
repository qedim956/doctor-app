import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module.js';
import { NotificationsService } from './application/notifications.service.js';
import { PUSH_SENDER, PUSH_TOKEN_REPOSITORY } from './domain/push.js';
import { NotificationsController } from './http/notifications.controller.js';
import { DisabledPushSender, DrizzlePushTokenRepository, ExpoPushSender } from './infrastructure/push.repositories.js';

@Module({
  imports: [PatientsModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    { provide: PUSH_TOKEN_REPOSITORY, useClass: DrizzlePushTokenRepository },
    { provide: PUSH_SENDER, useFactory: () => (process.env.PUSH_ENABLED === 'true' ? new ExpoPushSender() : new DisabledPushSender()) },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
