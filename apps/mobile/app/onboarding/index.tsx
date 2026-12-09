import { Redirect } from 'expo-router';
import { useOnboarding } from '../../src/onboarding/state';
import { activeSteps } from '../../src/onboarding/steps';

/** Resume where the user left off (the saved step), or start at the first one. */
export default function OnboardingIndex() {
  const { state } = useOnboarding();
  const steps = activeSteps();
  const step = steps.includes(state.step) ? state.step : steps[0];
  return <Redirect href={{ pathname: '/onboarding/[step]', params: { step } }} />;
}
