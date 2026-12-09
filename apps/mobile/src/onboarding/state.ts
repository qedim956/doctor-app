import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { CONDITION_OPTIONS, GOAL_OPTIONS, SOURCE_OPTIONS, type ConditionId, type GoalId, type SourceId } from './options';
import { isStepId, type StepId } from './steps';

export interface OnboardingState {
  version: 1;
  step: StepId;
  completed: boolean;
  source: SourceId | null;
  goals: GoalId[];
  conditions: ConditionId[];
  ageYears: number | null;
  weightKg: number | null;
  weightUnit: 'kg' | 'lbs';
  heightCm: number | null;
  heightUnit: 'cm' | 'ft';
  notifications: 'granted' | 'denied' | 'skipped' | null;
  firstTask: 'doctor' | 'labs' | null;
}

export const initialOnboardingState: OnboardingState = {
  version: 1,
  step: 'welcome',
  completed: false,
  source: null,
  goals: [],
  conditions: [],
  ageYears: null,
  weightKg: null,
  weightUnit: 'kg',
  heightCm: null,
  heightUnit: 'cm',
  notifications: null,
  firstTask: null,
};

// Encrypted on device (answers include self-reported health conditions).
const KEY = 'onboarding-state-v1';

let state: OnboardingState = initialOnboardingState;
let loaded = false;
let snapshot = { state, loaded };
let writing: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function emit() {
  snapshot = { state, loaded };
  for (const l of listeners) l();
}

const pick = <T extends string>(allowed: readonly { id: T }[], v: unknown): T | null =>
  allowed.find((o) => o.id === v)?.id ?? null;
const pickAll = <T extends string>(allowed: readonly { id: T }[], v: unknown): T[] =>
  Array.isArray(v) ? v.map((x) => pick(allowed, x)).filter((x): x is T => x !== null) : [];
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Field by field, so a stored value from an older build can never crash the flow. */
function parse(raw: string): OnboardingState | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const r: Record<string, unknown> = { ...v };
  if (r.version !== 1) return null;
  const notifications = r.notifications;
  return {
    version: 1,
    step: isStepId(r.step) ? r.step : 'welcome',
    completed: r.completed === true,
    source: pick(SOURCE_OPTIONS, r.source),
    goals: pickAll(GOAL_OPTIONS, r.goals),
    conditions: pickAll(CONDITION_OPTIONS, r.conditions),
    ageYears: num(r.ageYears),
    weightKg: num(r.weightKg),
    weightUnit: r.weightUnit === 'lbs' ? 'lbs' : 'kg',
    heightCm: num(r.heightCm),
    heightUnit: r.heightUnit === 'ft' ? 'ft' : 'cm',
    notifications:
      notifications === 'granted' || notifications === 'denied' || notifications === 'skipped' ? notifications : null,
    firstTask: r.firstTask === 'doctor' || r.firstTask === 'labs' ? r.firstTask : null,
  };
}

function persist(): Promise<void> {
  const json = JSON.stringify(state);
  writing = writing.then(async () => {
    try {
      await SecureStore.setItemAsync(KEY, json);
    } catch {
      // storage unavailable (e.g. web): the flow still works for this session
    }
  });
  return writing;
}

export async function loadOnboarding(): Promise<void> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    const parsed = raw ? parse(raw) : null;
    if (parsed) state = parsed;
  } catch {
    // keep the initial state
  }
  loaded = true;
  emit();
}

export function updateOnboarding(patch: Partial<Omit<OnboardingState, 'version'>>): Promise<void> {
  state = { ...state, ...patch };
  emit();
  return persist();
}

export function getOnboardingState(): OnboardingState {
  return state;
}

/** Resolves when every pending write has reached storage. */
export function flushOnboarding(): Promise<void> {
  return writing;
}

export function completeOnboarding(): Promise<void> {
  return updateOnboarding({ completed: true });
}

/** Debug only: start the flow again from the first screen. */
export function resetOnboarding(): Promise<void> {
  state = initialOnboardingState;
  emit();
  return persist();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOnboarding() {
  return useSyncExternalStore(subscribe, () => snapshot);
}
