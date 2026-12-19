import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type CatalogEntry,
  dayRange,
  DEFAULT_TIME_ZONE,
  diaryProgress,
  FUTURE_TOLERANCE_MS,
  localDateOf,
  type ParsedFoodLogInput,
  PLAN_VALUE_KEYS,
  type PlanValues,
  msg,
} from '@clinic/domain';
import { DomainError, NotFoundError } from '../../../common/errors.js';
import { emptyPlanValues, FoodCatalogService } from '../../meal-plans/application/food-catalog.service.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { FOOD_LOG_REPOSITORY, type FoodLogEntry, type FoodLogRepository } from '../domain/food-log.js';

const round1 = (n: number) => Math.round(n * 10) / 10;
const VALUE_KEYS = PLAN_VALUE_KEYS;

class FoodLogError extends DomainError {
  constructor(
    message: string,
    override readonly code: string,
  ) {
    super(message);
  }
}

/** Values of `amount` of a catalog entry (recipe per serving, food per 100 g). */
function scaled(e: CatalogEntry, amount: number, unit: 'serving' | 'g'): PlanValues {
  const f = unit === 'serving' ? amount : amount / 100;
  const out = emptyPlanValues();
  for (const k of VALUE_KEYS) {
    const v = e.values[k];
    out[k] = v === null ? null : round1(v * f);
  }
  return out;
}

/** Sum; one unknown value makes the total unknown (never counted as 0). */
function sum(entries: FoodLogEntry[]): PlanValues {
  const out = emptyPlanValues();
  for (const k of VALUE_KEYS) {
    let total: number | null = 0;
    for (const e of entries) {
      const v = e.values[k];
      if (v === null || total === null) {
        total = null;
        break;
      }
      total += v;
    }
    out[k] = total === null ? null : round1(total);
  }
  return out;
}

/** Food diary (CLAUDE.md §12). The day is the patient's local day (Asia/Baku). */
@Injectable()
export class FoodLogsService {
  constructor(
    @Inject(FOOD_LOG_REPOSITORY) private readonly repo: FoodLogRepository,
    private readonly catalog: FoodCatalogService,
    private readonly targets: NutrientTargetsService,
    private readonly patients: PatientsService,
  ) {}

  async add(patientId: string, input: ParsedFoodLogInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    const eatenAt = input.eatenAt ? new Date(input.eatenAt) : now;
    if (eatenAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
      throw new FoodLogError(msg('eaten_in_future'), 'eaten_in_future');
    }
    const entry = (await this.catalog.build()).get(input.ref);
    if (!entry?.usable) throw new FoodLogError(msg('food_not_available'), 'food_not_available');
    const log: FoodLogEntry = {
      id: randomUUID(),
      patientId,
      eatenAt,
      mealType: input.mealType,
      ref: input.ref,
      names: entry.names,
      amount: input.amount,
      unit: input.unit,
      values: scaled(entry, input.amount, input.unit),
      waterMl: entry.kind === 'food' && entry.waterPer100g != null && input.unit === 'g' ? round1((entry.waterPer100g * input.amount) / 100) : null,
      source: input.source,
      planId: input.planId ?? null,
      createdBy: userId,
      createdAt: now,
    };
    await this.repo.insert(log);
    return log;
  }

  /** Undo (insert-only): the entry stays in the history and stops counting. */
  async void(patientId: string, entryId: string, userId: string, now: Date) {
    const e = await this.repo.findById(entryId);
    if (!e || e.patientId !== patientId) throw new NotFoundError(msg('entry_not_found'));
    await this.repo.insertVoid({ entryId, voidedBy: userId, voidedAt: now });
  }

  /** One day's entries, totals and progress against the approved targets. */
  async day(patientId: string, date: string | undefined, now: Date) {
    await this.patients.get(patientId);
    const d = date ?? localDateOf(now, DEFAULT_TIME_ZONE);
    const { start, end } = dayRange(d, DEFAULT_TIME_ZONE);
    const [entries, targets] = await Promise.all([this.repo.listBetween(patientId, start, end), this.targets.targets(patientId, now)]);
    const totals = sum(entries);
    return {
      date: d,
      entries,
      totals,
      targetsStatus: targets.status,
      progress: targets.status === 'ready' ? diaryProgress(totals, targets.targets) : [],
    };
  }

  /** Totals and entry count per local day (food-record assessment). */
  async dailyTotals(patientId: string, dates: string[]) {
    await this.patients.get(patientId);
    return Promise.all(
      dates.map(async (date) => {
        const { start, end } = dayRange(date, DEFAULT_TIME_ZONE);
        const entries = await this.repo.listBetween(patientId, start, end);
        return { date, entries: entries.length, totals: sum(entries) };
      }),
    );
  }

  /**
   * Water from the food diary on one local day (K14, owner 2026-12-20). Unknown water is never
   * counted as 0: those entries are only counted so the app can say they are left out.
   */
  async waterOfDays(patientId: string, dates: string[]) {
    return Promise.all(
      dates.map(async (date) => {
        const { start, end } = dayRange(date, DEFAULT_TIME_ZONE);
        const entries = await this.repo.listBetween(patientId, start, end);
        const known = entries.filter((e) => e.waterMl !== null);
        return { date, ml: Math.round(known.reduce((a, e) => a + (e.waterMl ?? 0), 0)), unknownEntries: entries.length - known.length };
      }),
    );
  }

  /** Distinct recent items to log again with one tap. */
  async recent(patientId: string) {
    const seen = new Set<string>();
    const out: Array<Pick<FoodLogEntry, 'ref' | 'names' | 'amount' | 'unit' | 'mealType'>> = [];
    for (const e of await this.repo.listRecent(patientId, 50)) {
      const key = `${e.ref}|${e.amount}|${e.unit}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ref: e.ref, names: e.names, amount: e.amount, unit: e.unit, mealType: e.mealType });
      if (out.length === 10) break;
    }
    return out;
  }

  /** Search approved recipes and verified foods by name (AZ / RU / EN). */
  async search(text: string) {
    const t = text.trim().toLocaleLowerCase('az');
    if (t.length < 2) return [];
    return [...(await this.catalog.build()).values()]
      .filter((e) => e.usable && Object.values(e.names).some((n) => n.toLocaleLowerCase('az').includes(t)))
      .sort((a, b) => (a.kind === b.kind ? a.names.az.localeCompare(b.names.az, 'az') : a.kind === 'recipe' ? -1 : 1))
      .slice(0, 30)
      .map((e) => ({
        ref: e.ref,
        kind: e.kind,
        names: e.names,
        category: e.category,
        per: e.kind === 'recipe' ? 'serving' : '100g',
        values: e.values,
        // Foods only: a recipe mixes sources.
        phosphorusSource: e.kind === 'food' ? this.targets.phosphorusSource(e.category) : null,
      }));
  }
}
