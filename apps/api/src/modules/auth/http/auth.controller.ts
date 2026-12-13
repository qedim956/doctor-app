import { Body, Controller, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  type ChangePasswordInput,
  changePasswordSchema,
  type ForgotPasswordInput,
  forgotPasswordSchema,
  type LoginInput,
  loginSchema,
  type RefreshInput,
  refreshSchema,
  type RegisterDoctorData,
  registerDoctorSchema,
  type RegisterPatientInput,
  registerPatientSchema,
  type ResetPasswordInput,
  resetPasswordSchema,
  type SetLanguageInput,
  setLanguageSchema,
} from '@clinic/domain';
import {
  AllowPendingPasswordChange,
  type AuthUser,
  CurrentUser,
  Public,
} from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { AuthService } from '../application/auth.service.js';
import { CapabilitiesService } from '../application/capabilities.service.js';

const MINUTE = 60_000;

/** Brute-force protection per client IP (technical limits, not clinical). */
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly capabilities: CapabilitiesService,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  login(@Body(new ZodValidationPipe(loginSchema)) body: LoginInput) {
    return this.auth.login(body, new Date());
  }

  /** Self-registration from the app (patient). Returns a session. */
  @Post('register/patient')
  @Public()
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: MINUTE } })
  registerPatient(@Body(new ZodValidationPipe(registerPatientSchema)) body: RegisterPatientInput) {
    return this.auth.registerPatient({ ...body, birthDate: new Date(body.birthDate) }, new Date());
  }

  /** Self-registration from the app (doctor, pending approval). Returns a session. */
  @Post('register/doctor')
  @Public()
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: MINUTE } })
  registerDoctor(@Body(new ZodValidationPipe(registerDoctorSchema)) body: RegisterDoctorData) {
    return this.auth.registerDoctor(body, new Date());
  }

  @Post('refresh')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE } })
  refresh(@Body(new ZodValidationPipe(refreshSchema)) body: RefreshInput) {
    return this.auth.refresh(body.refreshToken, new Date());
  }

  /** Public on purpose: the refresh token in the body is the proof. */
  @Post('logout')
  @Public()
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: MINUTE } })
  async logout(@Body(new ZodValidationPipe(refreshSchema)) body: RefreshInput) {
    await this.auth.logout(body.refreshToken, new Date());
  }

  @Get('me')
  @AllowPendingPasswordChange()
  /** With the capabilities, so clients can show admin/review areas (the API still checks each call). */
  async me(@CurrentUser() user: AuthUser) {
    return { ...(await this.auth.me(user.userId)), capabilities: await this.capabilities.of(user.userId) };
  }

  @Patch('me/language')
  @AllowPendingPasswordChange()
  setLanguage(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(setLanguageSchema)) body: SetLanguageInput) {
    return this.auth.setLanguage(user.userId, body.language);
  }

  @Post('change-password')
  @AllowPendingPasswordChange()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
  ) {
    return this.auth.changePassword(user.userId, body, new Date());
  }

  /** Always 204, whether or not the email exists. */
  @Post('forgot-password')
  @Public()
  @HttpCode(204)
  @Throttle({ default: { limit: 3, ttl: MINUTE } })
  async forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput) {
    await this.auth.forgotPassword(body.email, new Date());
  }

  @Post('reset-password')
  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: MINUTE } })
  resetPassword(@Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput) {
    return this.auth.resetPassword(body, new Date());
  }
}
