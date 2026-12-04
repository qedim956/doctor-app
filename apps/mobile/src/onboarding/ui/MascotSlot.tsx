import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { IconName } from '../../components/charts';
import { t } from '../../i18n';
import { ob } from '../theme';

export type MascotPose = 'wave' | 'comfort' | 'bell' | 'celebrate' | 'think';

// Placeholder: a round drop with a face; the badge marks the pose.
// Replace this component's body with the final artwork per pose.
const BADGE: Record<MascotPose, IconName> = {
  wave: 'hand-wave',
  comfort: 'heart',
  bell: 'bell-ring',
  celebrate: 'party-popper',
  think: 'lightbulb-on-outline',
};

export function MascotSlot({ pose, size = 120 }: { pose: MascotPose; size?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={t('common.mascot')} style={{ width: size, height: size, alignSelf: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d="M50 6 C50 6 18 44 18 64 a32 32 0 0 0 64 0 C82 44 50 6 50 6 Z" fill={ob.accent} />
        <Circle cx="40" cy="62" r="4" fill={ob.onAccent} />
        <Circle cx="60" cy="62" r="4" fill={ob.onAccent} />
        <Path d="M40 74 Q50 82 60 74" stroke={ob.onAccent} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      </Svg>
      <View
        style={{
          position: 'absolute',
          right: 0,
          top: size * 0.15,
          width: size * 0.32,
          height: size * 0.32,
          borderRadius: size * 0.16,
          backgroundColor: ob.card,
          borderWidth: 1,
          borderColor: ob.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <MaterialCommunityIcons name={BADGE[pose]} size={size * 0.18} color={ob.accent} />
      </View>
    </View>
  );
}
