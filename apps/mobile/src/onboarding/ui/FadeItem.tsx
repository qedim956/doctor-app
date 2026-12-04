import type { ReactNode } from 'react';
import Animated, { FadeInDown } from 'react-native-reanimated';

/** Children fade in one after another: pass their position as `index`. */
export function FadeItem({ index, children }: { index: number; children: ReactNode }) {
  return <Animated.View entering={FadeInDown.delay(index * 90).duration(350)}>{children}</Animated.View>;
}
