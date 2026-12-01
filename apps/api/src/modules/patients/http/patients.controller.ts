import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { type CreatePatientInput, createPatientSchema } from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, OwnPatient, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { PatientsService } from '../application/patients.service.js';

/**
 * Doctor-only, except reading a single record: a patient may read their own.
 * A doctor works only with linked patients (CLAUDE.md §5); the guard checks the link.
 */
@Controller('patients')
@Roles('doctor')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Post()
  @Audit('patient.create', { patientFromResult: 'id' })
  create(@Body(new ZodValidationPipe(createPatientSchema)) body: CreatePatientInput, @CurrentUser() user: AuthUser) {
    return this.patients.register({ ...body, birthDate: new Date(body.birthDate) }, user.userId);
  }

  @Get()
  @Audit('patient.list')
  async list(@CurrentUser() user: AuthUser) {
    const now = new Date();
    return (await this.patients.listForDoctor(user.userId)).map((p) => p.toView(now));
  }

  @Get(':id')
  @Roles('doctor', 'patient')
  @OwnPatient('id')
  @Audit('patient.read', { patientParam: 'id' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return (await this.patients.get(id)).toView(new Date());
  }

  @Delete(':id')
  @HttpCode(204)
  @OwnPatient('id')
  @Audit('patient.delete', { patientParam: 'id' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.patients.delete(id);
  }
}
