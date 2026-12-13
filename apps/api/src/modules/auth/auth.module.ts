import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { CareTeamModule } from '../care-team/care-team.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { AuthService } from './application/auth.service.js';
import { CapabilitiesService } from './application/capabilities.service.js';
import { CAPABILITY_REPOSITORY } from './domain/capabilities.js';
import { DrizzleCapabilityRepository } from './infrastructure/drizzle-capability.repository.js';
import { EMAIL_SENDER, PASSWORD_HASHER, SECRETS, TOKEN_SIGNER } from './application/ports.js';
import {
  PASSWORD_RESET_CODE_REPOSITORY,
  REFRESH_TOKEN_REPOSITORY,
  USER_REPOSITORY,
} from './domain/auth.repositories.js';
import { AuthController } from './http/auth.controller.js';
import { AuthGuard } from './http/auth.guard.js';
import { PatientAccountController } from './http/patient-account.controller.js';
import { AUTH_CONFIG, type AuthConfig, readAuthConfig } from './infrastructure/auth.config.js';
import { ConsoleEmailSender } from './infrastructure/console-email-sender.js';
import { CryptoSecrets } from './infrastructure/crypto-secrets.js';
import { DrizzlePasswordResetCodeRepository } from './infrastructure/drizzle-password-reset-code.repository.js';
import { DrizzleRefreshTokenRepository } from './infrastructure/drizzle-refresh-token.repository.js';
import { DrizzleUserRepository } from './infrastructure/drizzle-user.repository.js';
import { JoseTokenSigner } from './infrastructure/jose-token-signer.js';
import { ScryptPasswordHasher } from './infrastructure/scrypt-password-hasher.js';

@Module({
  // Default throttler; the limits are set per route with @Throttle.
  imports: [PatientsModule, CareTeamModule, ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }])],
  controllers: [AuthController, PatientAccountController],
  providers: [
    AuthService,
    CapabilitiesService,
    { provide: CAPABILITY_REPOSITORY, useClass: DrizzleCapabilityRepository },
    { provide: AUTH_CONFIG, useFactory: () => readAuthConfig(process.env) },
    { provide: USER_REPOSITORY, useClass: DrizzleUserRepository },
    { provide: REFRESH_TOKEN_REPOSITORY, useClass: DrizzleRefreshTokenRepository },
    { provide: PASSWORD_RESET_CODE_REPOSITORY, useClass: DrizzlePasswordResetCodeRepository },
    { provide: PASSWORD_HASHER, useValue: new ScryptPasswordHasher() },
    {
      provide: TOKEN_SIGNER,
      inject: [AUTH_CONFIG],
      useFactory: (c: AuthConfig) => new JoseTokenSigner(c.jwtSecret),
    },
    {
      provide: SECRETS,
      inject: [AUTH_CONFIG],
      useFactory: (c: AuthConfig) => new CryptoSecrets(c.resetCodePepper),
    },
    { provide: EMAIL_SENDER, useClass: ConsoleEmailSender },
    // Secure by default: every route in the app needs a token unless @Public().
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AuthService, CapabilitiesService],
})
export class AuthModule {}
