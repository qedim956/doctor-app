import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ob } from '../theme';
import { ProgressHeader } from './ProgressHeader';

interface Props {
  /** Shows the back arrow + progress bar. */
  progress?: { current: number; total: number; onBack: () => void };
  /** Replaces the progress header (e.g. the welcome screen's language pill). */
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

/** Dark background with a light teal tint at the top, header, scrollable body, pinned footer. */
export function OnboardingScaffold({ progress, header, footer, children }: Props) {
  return (
    <View style={styles.root}>
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={ob.bgTint} />
            <Stop offset="0.45" stopColor={ob.bg} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#bg)" />
      </Svg>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            {progress ? <ProgressHeader {...progress} /> : header}
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ob.bg },
  header: { paddingHorizontal: 20, paddingTop: 8, minHeight: 56, justifyContent: 'center' },
  body: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24, gap: 12 },
  footer: { paddingHorizontal: 20, paddingBottom: 12, paddingTop: 8, gap: 8 },
});
