import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { RuleSource } from '@clinic/domain';
import { useTheme } from '../theme/useTheme';
import { AppText } from './ui';
import { type MessageKey, tr } from '../i18n/translate';

const APPROVAL = {
  approved: 'rule.approved',
  reconfirm: 'rule.reconfirm',
  requires_approval: 'rule.requiresApproval',
} as const satisfies Record<RuleSource['approval'], MessageKey>;

/** "i" icon next to a number: source, section, evidence grade and a short explanation (from the reference). */
export function RuleInfo({ sources }: { sources: RuleSource[] }) {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  if (sources.length === 0) return null;
  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={tr(open ? 'rule.hideSource' : 'rule.showSource')}
        hitSlop={12}
        style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
      >
        <MaterialCommunityIcons name={open ? 'information' : 'information-outline'} size={20} color={colors.info} />
      </Pressable>
      {open &&
        sources.map((s) => (
          <View key={s.ruleId} className="mt-1 gap-0.5 rounded-lg bg-info-soft p-2">
            <AppText variant="caption">{s.statement}</AppText>
            <AppText variant="caption">
              {s.guideline} ({s.year}) · {s.section}
              {s.evidenceGrade ? tr('rule.grade', { grade: s.evidenceGrade }) : ''}
            </AppText>
            <AppText variant="caption">{tr('rule.status', { status: tr(APPROVAL[s.approval]) })}</AppText>
          </View>
        ))}
    </View>
  );
}

/** Shown on every result screen. */
export function Disclaimer() {
  return <AppText variant="caption" className="text-center">{tr('rule.disclaimer')}</AppText>;
}
