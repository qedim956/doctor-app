import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { track } from '../../src/onboarding/analytics';
import { completeOnboarding, getOnboardingState, updateOnboarding, useOnboarding } from '../../src/onboarding/state';
import { activeSteps, isStepId } from '../../src/onboarding/steps';
import { STEP_SCREENS, type StepProps } from '../../src/onboarding/steps/index';

export default function OnboardingStepRoute() {
  const params = useLocalSearchParams<{ step: string }>();
  const { state } = useOnboarding();
  const steps = activeSteps();
  const id = isStepId(params.step) && steps.includes(params.step) ? params.step : steps[0]!;
  const index = steps.indexOf(id);

  useEffect(() => {
    void updateOnboarding({ step: id });
    track('onboarding_step_view', { step: id, index });
  }, [id, index]);

  const finish: StepProps['finish'] = (to) => {
    track('onboarding_complete', { exit: to });
    router.replace(to);
    void completeOnboarding();
  };

  const next = () => {
    const following = steps[index + 1];
    if (following) router.push({ pathname: '/onboarding/[step]', params: { step: following } });
    else finish(getOnboardingState().firstTask ? '/register-patient' : '/welcome');
  };

  const back = () => {
    if (router.canGoBack()) router.back();
    else if (index > 0) router.replace({ pathname: '/onboarding/[step]', params: { step: steps[index - 1]! } });
  };

  const Screen = STEP_SCREENS[id];
  return <Screen state={state} progress={{ current: index, total: steps.length - 1, onBack: back }} next={next} finish={finish} />;
}
