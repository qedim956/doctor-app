// Safety states of the clinical engine (CLAUDE.md §7). Unknown is never zero, and anything
// that is not `ready` means: no personalized plan.

export const SAFETY_STATES = [
  'ready',
  'incomplete_data',
  'stale_data',
  'conflicting_data',
  'out_of_scope',
  'requires_clinician_review',
  'blocked',
] as const;
export type SafetyState = (typeof SAFETY_STATES)[number];

/** States a questionnaire stop can raise: each one stops the plan and refers to the doctor. */
export const STOP_STATES = [
  'out_of_scope',
  'conflicting_data',
  'requires_clinician_review',
  'blocked',
] as const satisfies readonly SafetyState[];
export type StopState = (typeof STOP_STATES)[number];
