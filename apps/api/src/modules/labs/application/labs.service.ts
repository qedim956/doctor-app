import { Inject, Injectable } from '@nestjs/common';
import type { LabType } from '@clinic/domain';
import { calcAge, calcEgfrCkdEpi2021 } from '@clinic/domain';
import { PatientsService } from '../../patients/application/patients.service.js';
import { LabResult } from '../domain/lab-result.js';
import {
  LAB_RESULT_REPOSITORY,
  type LabResultRepository,
} from '../domain/lab-result.repository.js';

@Injectable()
export class LabsService {
  constructor(
    @Inject(LAB_RESULT_REPOSITORY) private readonly repo: LabResultRepository,
    private readonly patients: PatientsService,
  ) {}

  async add(
    patientId: string,
    input: { type: LabType; value: number; unit: string; takenAt: Date },
  ) {
    await this.patients.get(patientId); // yoxdursa NotFoundError → 404

    const result = LabResult.create({ ...input, patientId }, new Date());
    await this.repo.save(result);
    return result;
  }

  async list(patientId: string, type?: LabType) {
    await this.patients.get(patientId);
    return this.repo.listByPatient(patientId, type);
  }

  async summary(patientId: string) {
    // 1. xəstə: yoxdursa, add()-dəki kimi eyni xəta
    const patient = await this.patients.get(patientId);
    const { birthDate, sex } = patient.toSnapshot();

    // 2. hər növdən ən son nəticə
    const latest = await this.repo.latestByPatient(patientId);

    // 3. kreatinini tap
    const creatinine = latest
      .map((r) => r.toSnapshot())
      .find((r) => r.type === 'creatinine');

    // 4. eGFR
    let egfr: null | {
      value: number;
      formula: string;
      basedOnLabId: string;
      takenAt: Date;
    } = null;

    if (creatinine) {
      const age = calcAge(birthDate, creatinine.takenAt); // analiz tarixinə görə yaş
      if (age >= 18) {
        egfr = {
          value: Math.round(
            calcEgfrCkdEpi2021({
              creatinineUmolL: creatinine.canonicalValue,
              age,
              sex,
            }),
          ),
          formula: 'CKD-EPI 2021',
          basedOnLabId: creatinine.id,
          takenAt: creatinine.takenAt,
        };
      }
    }

    // 5.
    return { latest: latest.map((r) => r.toJSON()), egfr };
  }
}
