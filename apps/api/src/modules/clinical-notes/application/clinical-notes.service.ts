import { Inject, Injectable } from '@nestjs/common';
import { PAGE_LIMIT_DEFAULT, type PageQuery, toPage } from '@clinic/domain';
import { CareTeamService } from '../../care-team/application/care-team.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import {
  CLINICAL_NOTE_REPOSITORY,
  type ClinicalNote,
  type ClinicalNoteRepository,
  newClinicalNote,
} from '../domain/clinical-note.js';

@Injectable()
export class ClinicalNotesService {
  constructor(
    @Inject(CLINICAL_NOTE_REPOSITORY) private readonly repo: ClinicalNoteRepository,
    private readonly patients: PatientsService,
    private readonly careTeam: CareTeamService,
  ) {}

  async add(patientId: string, authorUserId: string, text: string, now: Date) {
    await this.patients.get(patientId);
    const note = newClinicalNote({ patientId, authorUserId, text }, now);
    await this.repo.insert(note);
    const [view] = await this.withAuthor([note]);
    return view;
  }

  /** Newest first, one page. */
  async list(patientId: string, page: PageQuery = { limit: PAGE_LIMIT_DEFAULT }) {
    await this.patients.get(patientId);
    const p = toPage(await this.repo.listByPatient(patientId, page), page.limit, (n) => ({ at: n.createdAt.toISOString(), id: n.id }));
    return { items: await this.withAuthor(p.items), nextCursor: p.nextCursor };
  }

  /** The author is shown by their public profile name, never the email. */
  private async withAuthor(notes: ClinicalNote[]) {
    const names = new Map<string, string | null>();
    for (const id of new Set(notes.map((n) => n.authorUserId))) {
      names.set(id, (await this.careTeam.getProfile(id))?.fullName ?? null);
    }
    return notes.map((n) => ({
      id: n.id,
      patientId: n.patientId,
      text: n.text,
      createdAt: n.createdAt,
      author: { id: n.authorUserId, fullName: names.get(n.authorUserId) ?? null },
    }));
  }
}
