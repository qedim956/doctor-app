import { readFileSync } from 'node:fs';
import { DomainError } from '../../../common/errors.js';
import { AnswerRecord } from './answer-record.js';
import { QuestionnaireVersion } from './questionnaire-version.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const intake: unknown = JSON.parse(
  readFileSync(new URL('../../../../content/questionnaires/intake.v10.json', import.meta.url), 'utf8'),
);

describe('QuestionnaireVersion.create', () => {
  it('takes key, version, status and source from the validated definition', () => {
    const { version, warnings } = QuestionnaireVersion.create(intake, NOW);
    expect(version.toSnapshot()).toMatchObject({
      key: 'intake',
      version: 10,
      status: 'approved',
      approvedBy: 'Dr. Leyla Elmarlı Babayeva',
      approvedAt: new Date('2026-12-20'),
      createdAt: NOW,
    });
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('turns an invalid definition into a DomainError (→ 400)', () => {
    expect(() => QuestionnaireVersion.create({ key: 'x' }, NOW)).toThrow(DomainError);
  });
});

describe('AnswerRecord.create', () => {
  const base = { patientId: 'p1', versionId: 'v1', fieldKey: 'core.weight', answeredBy: 'u1' };

  it.each([{ value: 72.5 }, { value: ['a', 'b'] }, { unknown: true }])('accepts %j', (answer) => {
    expect(AnswerRecord.create({ ...base, answer }, NOW).toSnapshot()).toMatchObject({ answer, answeredAt: NOW });
  });

  it.each([null, 72, { value: { nested: 1 } }, { unknown: false }, { value: 1, extra: 2 }])('rejects %j', (answer) => {
    expect(() => AnswerRecord.create({ ...base, answer }, NOW)).toThrow(DomainError);
  });
});
