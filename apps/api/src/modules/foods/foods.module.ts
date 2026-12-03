import { Module } from '@nestjs/common';
import { FoodsService } from './application/foods.service.js';
import { FOOD_REPOSITORY } from './domain/food.js';
import { FoodsController } from './http/foods.controller.js';
import { DrizzleFoodRepository } from './infrastructure/food.repositories.js';

@Module({
  controllers: [FoodsController],
  providers: [FoodsService, { provide: FOOD_REPOSITORY, useClass: DrizzleFoodRepository }],
  exports: [FoodsService],
})
export class FoodsModule {}
