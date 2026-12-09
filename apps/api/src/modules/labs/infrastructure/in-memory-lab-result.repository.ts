import type { LabType, PageQuery } from '@clinic/domain';
import { pageInMemory } from '../../../common/keyset.js';
import { LabResult, type LabVerification } from '../domain/lab-result.js';
import type { LabResultRepository } from '../domain/lab-result.repository.js';

/** Test double with the same semantics as the Drizzle adapter. */
export class InMemoryLabResultRepository implements LabResultRepository {
  private readonly rows: LabResult[] = [];
  readonly verifications = new Map<string, LabVerification>();

  constructor(initial: LabResult[] = []) {
    for (const r of initial) this.store(r);
  }

  async save(result: LabResult): Promise<void> {
    this.store(result);
  }

  async findById(id: string): Promise<LabResult | null> {
    const row = this.rows.find((r) => r.id === id);
    return row ? this.withVerification(row) : null;
  }

  async saveVerification(v: LabVerification): Promise<void> {
    if (!this.verifications.has(v.labResultId)) this.verifications.set(v.labResultId, v);
  }

  async listByPatient(patientId: string, page: PageQuery, type?: LabType): Promise<LabResult[]> {
    const mine = this.rows.filter((r) => r.patientId === patientId && (!type || r.toSnapshot().type === type));
    return pageInMemory(mine, (r) => r.toSnapshot().takenAt.toISOString(), page.cursor, page.limit).map((r) => this.withVerification(r));
  }

  async latestByPatient(patientId: string): Promise<LabResult[]> {
    const latest = new Map<LabType, LabResult>();
    for (const r of this.sorted()) {
      const s = r.toSnapshot();
      if (s.patientId === patientId && !latest.has(s.type)) latest.set(s.type, r);
    }
    return [...latest.values()].map((r) => this.withVerification(r));
  }

  private store(result: LabResult) {
    this.rows.push(LabResult.restore(result.toSnapshot()));
    if (result.verification) void this.saveVerification(result.verification);
  }

  /** Newest first, like ORDER BY taken_at DESC, created_at DESC. */
  private sorted() {
    const t = (r: LabResult) => r.toSnapshot();
    return [...this.rows].sort(
      (a, b) =>
        t(b).takenAt.getTime() - t(a).takenAt.getTime() || t(b).createdAt.getTime() - t(a).createdAt.getTime(),
    );
  }

  private withVerification(r: LabResult) {
    return LabResult.restore(r.toSnapshot(), this.verifications.get(r.id) ?? null);
  }
}
