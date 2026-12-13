import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  type Capability,
  capabilitySchema,
  type DoctorApprovalDecision,
  doctorApprovalDecisionSchema,
  type GrantCapabilityInput,
  grantCapabilitySchema,
} from '@clinic/domain';
import { Audit } from '../../../common/audit/audit.decorator.js';
import { type AuthUser, CurrentUser, RequireCapability, Roles } from '../../../common/auth/decorators.js';
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js';
import { CapabilitiesService } from '../../auth/application/capabilities.service.js';
import { CareTeamService } from '../../care-team/application/care-team.service.js';

/** Administrator (CLAUDE.md §14): doctor accounts and capabilities. No clinical authority here. */
@Controller('admin')
@Roles('doctor')
@RequireCapability('admin')
export class AdminController {
  constructor(
    private readonly careTeam: CareTeamService,
    private readonly capabilities: CapabilitiesService,
  ) {}

  @Get('doctors')
  @Audit('admin.doctors.read')
  async doctors() {
    return (await this.careTeam.allDoctors()).map((d) => ({
      userId: d.userId,
      fullName: d.fullName,
      degree: d.degree,
      specialty: d.specialty,
      workplaces: d.workplaces,
      approvalStatus: d.approvalStatus,
      approvedAt: d.approvedAt?.toISOString() ?? null,
      updatedAt: d.updatedAt.toISOString(),
    }));
  }

  @Post('doctors/:userId/approval')
  @HttpCode(204)
  @Audit('admin.doctor.approval')
  async setApproval(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body(new ZodValidationPipe(doctorApprovalDecisionSchema)) body: DoctorApprovalDecision,
  ) {
    await this.careTeam.setApproval(userId, body.status, new Date());
  }

  @Get('capabilities')
  @Audit('admin.capabilities.read')
  listCapabilities() {
    return this.capabilities.list();
  }

  @Post('capabilities')
  @Audit('admin.capability.grant')
  grant(@Body(new ZodValidationPipe(grantCapabilitySchema)) body: GrantCapabilityInput, @CurrentUser() user: AuthUser) {
    return this.capabilities.grant(body.email, body.capability, user.userId, new Date());
  }

  @Delete('capabilities/:userId/:capability')
  @HttpCode(204)
  @Audit('admin.capability.revoke')
  async revoke(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('capability', new ZodValidationPipe(capabilitySchema)) capability: Capability,
    @CurrentUser() user: AuthUser,
  ) {
    await this.capabilities.revoke(userId, capability, user.userId, new Date());
  }
}
