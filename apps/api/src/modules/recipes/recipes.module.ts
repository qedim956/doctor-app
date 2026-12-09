import { Module } from '@nestjs/common';
import { FoodsModule } from '../foods/foods.module.js';
import { RecipesService } from './application/recipes.service.js';
import { RECIPE_REPOSITORY } from './domain/recipe.js';
import { RecipesController } from './http/recipes.controller.js';
import { DrizzleRecipeRepository } from './infrastructure/recipe.repositories.js';

@Module({
  imports: [FoodsModule],
  controllers: [RecipesController],
  providers: [RecipesService, { provide: RECIPE_REPOSITORY, useClass: DrizzleRecipeRepository }],
  exports: [RecipesService],
})
export class RecipesModule {}
