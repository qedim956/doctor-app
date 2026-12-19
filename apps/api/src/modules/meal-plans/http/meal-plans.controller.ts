import { Body, Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { type MealPlanReviewInput, mealPlanReviewSchema, type MealSwapInput, mealSwapSchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { MealPlansService } from '../application/meal-plans.service.js';

@Controller('patients/:patientId/meal-plans')
@OwnPatient()
export class MealPlansController {
  constructor(private readonly plans: MealPlansService) {}

  /** Starts generation (AI proposes, backend validates); poll the list for the result. */
  @Post()
  @Audit('meal_plan.generate')
  generate(@Param('patientId', ParseUUIDPipe) patientId: string, @CurrentUser() user: AuthUser) {
    return this.plans.generate(patientId, user.userId, new Date());
  }

  @Get()
  @Audit('meal_plan.list')
  list(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.plans.list(patientId, new Date());
  }

  /** The newest doctor-approved plan, or null. */
  @Get('current')
  @Audit('meal_plan.current.read')
  async current(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return { plan: await this.plans.current(patientId, new Date()) };
  }

  @Get(':planId')
  @Audit('meal_plan.read')
  get(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return user.role === 'doctor' ? this.plans.getForDoctor(patientId, planId, new Date()) : this.plans.getForPatient(patientId, planId, new Date());
  }

  @Post(':planId/review')
  @Roles('doctor')
  @Audit('meal_plan.review')
  review(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body(new ZodValidationPipe(mealPlanReviewSchema)) body: MealPlanReviewInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.plans.review(patientId, planId, body, user.userId, new Date());
  }

  /** Patient: dishes that can replace one meal of an approved plan (decision 2026-12-19). */
  @Get(':planId/swap-options')
  @Roles('patient')
  @Audit('meal_plan.swap_options')
  swapOptions(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Query('day', ParseIntPipe) day: number,
    @Query('mealIndex', ParseIntPipe) mealIndex: number,
  ) {
    return this.plans.swapOptions(patientId, planId, day, mealIndex, new Date());
  }

  /** Patient: swap one meal; validated again, insert only, the doctor sees it. */
  @Post(':planId/swaps')
  @Roles('patient')
  @Audit('meal_plan.swap')
  swap(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body(new ZodValidationPipe(mealSwapSchema)) body: MealSwapInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.plans.swap(patientId, planId, body, user.userId, new Date());
  }
}
