import 'reflect-metadata';
import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { OwnPatient, Public, Roles } from '../auth/decorators.js';
import { ZodValidationPipe } from '../zod-validation.pipe.js';
import { buildOpenApi } from './openapi.js';

const input = z.object({ amountMl: z.number().int().positive(), note: z.string().optional() });

@Controller('patients/:patientId/things')
@OwnPatient()
class ThingsController {
  @Get()
  list(@Param('patientId') _id: string) {
    return [];
  }

  @Post()
  @Roles('doctor')
  add(@Param('patientId') _id: string, @Body(new ZodValidationPipe(input)) _body: z.infer<typeof input>) {
    return null;
  }
}

@Controller('health')
class HealthController {
  @Get()
  @Public()
  ok() {
    return 'ok';
  }
}

describe('buildOpenApi', () => {
  const doc = buildOpenApi([ThingsController, HealthController], '/api/v1', '1.0.0');

  it('paths carry the prefix and OpenAPI path parameters', () => {
    expect(Object.keys(doc.paths)).toEqual(['/api/v1/health', '/api/v1/patients/{patientId}/things']);
    expect(doc.paths['/api/v1/patients/{patientId}/things']?.get?.parameters).toEqual([{ name: 'patientId', in: 'path', required: true, schema: { type: 'string' } }]);
  });

  it('request body comes from the Zod schema of the validation pipe', () => {
    const body = doc.paths['/api/v1/patients/{patientId}/things']?.post?.requestBody as { content: { 'application/json': { schema: { properties: object; required: string[] } } } };
    const schema = body.content['application/json'].schema;
    expect(Object.keys(schema.properties)).toEqual(['amountMl', 'note']);
    expect(schema.required).toEqual(['amountMl']);
  });

  it('access: roles and own-patient from the guards, public routes need no token', () => {
    expect(doc.paths['/api/v1/patients/{patientId}/things']?.post?.description).toBe('Access: roles: doctor; own patient (patientId).');
    expect(doc.paths['/api/v1/health']?.get).toMatchObject({ security: [], description: 'Access: public.' });
    expect(doc.security).toEqual([{ bearer: [] }]);
  });
});
