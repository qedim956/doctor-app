import { z } from 'zod';
import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { FOOD_CATEGORIES } from '@clinic/domain';
import { Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { FOOD_SEARCH_MAX, FoodsService } from '../application/foods.service.js';

const searchSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(FOOD_CATEGORIES).optional(),
  limit: z.coerce.number().int().min(1).max(FOOD_SEARCH_MAX).optional(),
});

/** Reference data (not patient data): readable by signed-in patients and doctors. */
@Controller('foods')
@Roles('patient', 'doctor')
export class FoodsController {
  constructor(private readonly foods: FoodsService) {}

  @Get()
  search(@Query(new ZodValidationPipe(searchSchema)) query: z.infer<typeof searchSchema>) {
    return this.foods.search({ text: query.q, category: query.category, limit: query.limit });
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.foods.get(id);
  }
}
