import { View, type ViewProps } from 'react-native';

type Tone = 'default' | 'primary' | 'accent' | 'success' | 'info';
type Props = ViewProps & { tone?: Tone; className?: string };

const TONE: Record<Tone, string> = {
  default: 'bg-surface',
  primary: 'bg-primary-soft',
  accent: 'bg-accent-soft',
  success: 'bg-success-soft',
  info: 'bg-info-soft',
};

// Soft, borderless card with a gentle shadow (warm redesign).
export function Card({ tone = 'default', className = '', style, ...rest }: Props) {
  return (
    <View
      className={`gap-1 rounded-3xl p-5 ${TONE[tone]} ${className}`}
      style={[{ shadowColor: '#1E3A5F', shadowOpacity: tone === 'default' ? 0.08 : 0, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: tone === 'default' ? 2 : 0 }, style]}
      {...rest}
    />
  );
}
