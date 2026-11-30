import { Text, type TextProps } from 'react-native';

type Variant = 'title' | 'heading' | 'body' | 'label' | 'caption' | 'value';

const variantClass: Record<Variant, string> = {
  title: 'text-2xl font-bold text-foreground',
  heading: 'text-lg font-semibold text-foreground',
  body: 'text-base text-foreground',
  label: 'text-sm font-medium text-muted',
  caption: 'text-sm text-muted',
  value: 'text-4xl font-bold text-foreground',
};

type Props = TextProps & { variant?: Variant; className?: string };

// Text with a theme-aware default color (plain <Text> would stay black in dark mode).
export function AppText({ variant = 'body', className = '', ...rest }: Props) {
  return <Text className={`${variantClass[variant]} ${className}`} {...rest} />;
}
