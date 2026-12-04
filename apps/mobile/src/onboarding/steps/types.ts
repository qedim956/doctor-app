import type { OnboardingState } from '../state';

export interface StepProps {
  state: OnboardingState;
  /** Header progress for question screens; total excludes the welcome screen. */
  progress: { current: number; total: number; onBack: () => void };
  next: () => void;
  /** Leaves onboarding for good (flag is written) and opens `to`. */
  finish: (to: '/welcome' | '/login' | '/register-patient') => void;
}
