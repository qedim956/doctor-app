import { Inject, Injectable } from '@nestjs/common';
import { type ConsentDecisionInput, type ConsentDocuments, type ConsentKind, type Locale, msg } from '@clinic/domain';
import { ConflictError, DomainError, ForbiddenError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { CONSENT_DOCUMENTS, CONSENT_REPOSITORY, type ConsentRepository, newConsentRecord } from '../domain/consent.js';

/** Raised where a feature needs a consent the patient has not given (e.g. AI processing). */
export class ConsentRequiredError extends DomainError {
  override readonly code = 'consent_required';
  constructor() {
    super(msg('consent_required'));
  }
}

/** CLAUDE.md §19 consent management: versioned texts, insert-only decisions. */
@Injectable()
export class ConsentsService {
  constructor(
    @Inject(CONSENT_REPOSITORY) private readonly repo: ConsentRepository,
    @Inject(CONSENT_DOCUMENTS) private readonly docs: ConsentDocuments,
    private readonly patients: PatientsService,
  ) {}

  /** The texts in the caller's language and the patient's current decisions. */
  async status(patientId: string, language: Locale) {
    await this.patients.get(patientId);
    const latest = new Map((await this.repo.latest(patientId)).map((r) => [r.kind, r]));
    const documents = this.docs.documents.map((d) => {
      const r = latest.get(d.kind);
      return {
        kind: d.kind,
        version: d.version,
        required: d.required,
        title: d.title[language],
        body: d.body[language],
        // A decision on an earlier text no longer counts.
        granted: !!r && r.granted && r.documentVersion === d.version,
        decidedAt: r && r.documentVersion === d.version ? r.createdAt : null,
      };
    });
    return {
      status: this.docs.status,
      version: this.docs.version,
      documents,
      missingRequired: documents.some((d) => d.required && !d.granted),
    };
  }

  async decide(patientId: string, userId: string, input: ConsentDecisionInput, language: Locale, now: Date) {
    await this.patients.get(patientId);
    const doc = this.docs.documents.find((d) => d.kind === input.kind);
    if (!doc || doc.version !== input.version) throw new ConflictError(msg('consent_version_outdated'));
    // Withdrawing a required consent means leaving the service: handled by the clinic (open: deletion policy, §19).
    if (doc.required && !input.granted) throw new ForbiddenError(msg('consent_required_withdraw'));
    await this.repo.insert(newConsentRecord({ patientId, kind: input.kind, documentVersion: doc.version, granted: input.granted, userId }, now));
    return this.status(patientId, language);
  }

  async hasGranted(patientId: string, kind: ConsentKind) {
    const doc = this.docs.documents.find((d) => d.kind === kind);
    const r = (await this.repo.latest(patientId)).find((x) => x.kind === kind);
    return !!doc && !!r && r.granted && r.documentVersion === doc.version;
  }

  /** Throws `consent_required` unless the consent is current. */
  async require(patientId: string, kind: ConsentKind) {
    if (!(await this.hasGranted(patientId, kind))) throw new ConsentRequiredError();
  }
}
