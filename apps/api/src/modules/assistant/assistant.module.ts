import { Module } from '@nestjs/common';
import { ConsentsModule } from '../consents/consents.module.js';
import { FoodsModule } from '../foods/foods.module.js';
import { MealPlansModule } from '../meal-plans/meal-plans.module.js';
import { PatientsModule } from '../patients/patients.module.js';
import { AssistantService } from './application/assistant.service.js';
import { ASSISTANT_PROMPT, ASSISTANT_PROVIDER, ASSISTANT_REPOSITORY } from './domain/assistant.js';
import { AssistantController } from './http/assistant.controller.js';
import { AnthropicAssistantProvider, readAssistantConfig } from './infrastructure/anthropic-assistant.provider.js';
import { loadAssistantPrompt } from './infrastructure/assistant-prompt.loader.js';
import { DrizzleAssistantRepository } from './infrastructure/assistant.repositories.js';

@Module({
  imports: [ConsentsModule, MealPlansModule, FoodsModule, PatientsModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    { provide: ASSISTANT_REPOSITORY, useClass: DrizzleAssistantRepository },
    { provide: ASSISTANT_PROVIDER, useFactory: () => new AnthropicAssistantProvider(readAssistantConfig(process.env)) },
    { provide: ASSISTANT_PROMPT, useFactory: () => loadAssistantPrompt() },
  ],
})
export class AssistantModule {}
