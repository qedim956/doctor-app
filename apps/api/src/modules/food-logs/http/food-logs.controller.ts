import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { createFoodLogSchema, type ParsedFoodLogInput } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { FoodLogsService } from '../application/food-logs.service.js';

const dateQuery = z.iso.date().optional();
const textQuery = z.string().max(60).default('');

@Controller('patients/:patientId/food-logs')
@OwnPatient()
export class FoodLogsController {
  constructor(private readonly logs: FoodLogsService) {}

  @Post()
  @Audit('food_logs.create')
  create(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Body(new ZodValidationPipe(createFoodLogSchema)) body: ParsedFoodLogInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.logs.add(patientId, body, user.userId, new Date());
  }

  /** Undo (not delete): the entry stays in the history but stops counting. */
  @Post(':entryId/void')
  @HttpCode(204)
  @Audit('food_logs.void')
  async void(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Param('entryId', ParseUUIDPipe) entryId: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.logs.void(patientId, entryId, user.userId, new Date());
  }

  /** ?date=YYYY-MM-DD (patient's local day; default today). */
  @Get('day')
  @Audit('food_logs.read')
  day(@Param('patientId', ParseUUIDPipe) patientId: string, @Query('date', new ZodValidationPipe(dateQuery)) date: string | undefined) {
    return this.logs.day(patientId, date, new Date());
  }

  @Get('recent')
  @Audit('food_logs.read')
  recent(@Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.logs.recent(patientId);
  }

  /** Approved recipes and verified foods matching ?text= */
  @Get('catalog')
  search(@Query('text', new ZodValidationPipe(textQuery)) text: string) {
    return this.logs.search(text);
  }
}
