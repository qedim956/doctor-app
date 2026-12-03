import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { Roles } from '../../../common/auth/decorators.js';
import { RecipesService } from '../application/recipes.service.js';

/** Reference data (not patient data): readable by signed-in patients and doctors. */
@Controller('recipes')
@Roles('patient', 'doctor')
export class RecipesController {
  constructor(private readonly recipes: RecipesService) {}

  @Get()
  list() {
    return this.recipes.list();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.recipes.get(id);
  }
}
