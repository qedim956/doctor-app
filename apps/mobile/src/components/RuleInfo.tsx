import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { RuleSource } from '@clinic/domain';
import { useTheme } from '../theme/useTheme';
import { AppText } from './ui';

const APPROVAL: Record<RuleSource['approval'], string> = {
  approved: 'klinik təsdiqlənib',
  reconfirm: 'nefroloq yenidən təsdiqləməlidir',
  requires_approval: 'klinik təsdiq gözləyir',
};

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
        accessibilityLabel={open ? 'Mənbəni gizlət' : 'Mənbə və izah'}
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
              {s.evidenceGrade ? ` · dərəcə: ${s.evidenceGrade}` : ''}
            </AppText>
            <AppText variant="caption">Status: {APPROVAL[s.approval]}</AppText>
          </View>
        ))}
    </View>
  );
}

/** Shown on every result screen. */
export function Disclaimer() {
  return <AppText variant="caption" className="text-center">Bu məlumatlar həkim və dietoloq məsləhətini əvəz etmir.</AppText>;
}
