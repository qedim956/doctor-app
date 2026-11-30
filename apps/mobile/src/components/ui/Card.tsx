import { View, type ViewProps } from 'react-native';

type Props = ViewProps & { tone?: 'default' | 'primary'; className?: string };

export function Card({ tone = 'default', className = '', ...rest }: Props) {
  const toneClass =
    tone === 'primary' ? 'bg-primary-soft' : 'bg-surface border border-border';
  return <View className={`rounded-2xl p-4 gap-1 ${toneClass} ${className}`} {...rest} />;
}
