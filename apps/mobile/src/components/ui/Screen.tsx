import { ScrollView, type ScrollViewProps } from 'react-native';

// Standard scrollable screen body: themed background, padding and spacing.
export function Screen({ children, ...rest }: ScrollViewProps) {
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 p-4 pb-12"
      keyboardShouldPersistTaps="handled"
      {...rest}
    >
      {children}
    </ScrollView>
  );
}
