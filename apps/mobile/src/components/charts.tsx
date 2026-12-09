import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { ColorToken } from '../theme/colors';
import { useTheme } from '../theme/useTheme';
import { AppText } from './ui';
import { tr } from '../i18n/translate';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type Tone = 'primary' | 'accent' | 'success' | 'info' | 'danger';
const SOFT: Record<Tone, ColorToken> = { primary: 'primary-soft', accent: 'accent-soft', success: 'success-soft', info: 'info-soft', danger: 'danger-soft' };

/** Round soft background with a medical / food icon. */
export function IconBubble({ name, tone = 'primary', size = 44 }: { name: IconName; tone?: Tone; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors[SOFT[tone]], alignItems: 'center', justifyContent: 'center' }}>
      <MaterialCommunityIcons name={name} size={size * 0.55} color={colors[tone]} />
    </View>
  );
}

/** Circular progress (e.g. water today). `value / max`, capped at one full ring. */
export function RingGauge({
  value,
  max,
  tone = 'info',
  size = 120,
  children,
}: {
  value: number;
  max: number;
  tone?: Tone;
  size?: number;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const stroke = size * 0.1;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors[SOFT[tone]]} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors[tone]}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c * ratio} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

export type GaugeZone = { from: number; to: number; tone: Tone; label: string };

const polar = (cx: number, cy: number, r: number, angle: number) => ({ x: cx + r * Math.cos(angle), y: cy - r * Math.sin(angle) });
function arc(cx: number, cy: number, r: number, a1: number, a2: number) {
  const s = polar(cx, cy, r, a1);
  const e = polar(cx, cy, r, a2);
  return `M ${s.x} ${s.y} A ${r} ${r} 0 0 1 ${e.x} ${e.y}`;
}

/** Half-circle scale with coloured zones and a needle (e.g. BMI). */
export function SemiGauge({ value, min, max, zones, width = 260 }: { value: number; min: number; max: number; zones: GaugeZone[]; width?: number }) {
  const { colors } = useTheme();
  const stroke = 18;
  const r = (width - stroke) / 2;
  const cx = width / 2;
  const cy = r + stroke / 2;
  const angleOf = (v: number) => Math.PI * (1 - (Math.min(Math.max(v, min), max) - min) / (max - min));
  const needle = polar(cx, cy, r - stroke, angleOf(value));
  return (
    <Svg width={width} height={cy + 12}>
      {zones.map((z) => (
        <Path key={z.label} d={arc(cx, cy, r, angleOf(z.from), angleOf(z.to))} stroke={colors[z.tone]} strokeWidth={stroke} fill="none" />
      ))}
      <Line x1={cx} y1={cy} x2={needle.x} y2={needle.y} stroke={colors.foreground} strokeWidth={4} strokeLinecap="round" />
      <Circle cx={cx} cy={cy} r={8} fill={colors.foreground} />
    </Svg>
  );
}

/**
 * Bar towards a daily target: fills to `value`; a target range is shaded; past `max` turns red.
 */
export function TargetBar({
  label,
  value,
  min,
  max,
  unit,
  icon,
}: {
  label: string;
  value: number | null;
  min: number | null;
  max: number | null;
  unit: string;
  icon: IconName;
}) {
  const { colors } = useTheme();
  const top = Math.max(max ?? min ?? 1, value ?? 0) * 1.15 || 1;
  const pct = (v: number) => `${Math.min((v / top) * 100, 100)}%` as const;
  const over = value !== null && max !== null && value > max;
  const target = min !== null && max !== null ? (min === max ? `${Math.round(min)}` : `${Math.round(min)}–${Math.round(max)}`) : max !== null ? `≤ ${Math.round(max)}` : `≥ ${Math.round(min ?? 0)}`;
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center gap-2">
        <MaterialCommunityIcons name={icon} size={18} color={over ? colors.danger : colors.muted} />
        <AppText className="flex-1">{label}</AppText>
        <AppText className={`font-semibold ${over ? 'text-danger' : ''}`}>
          {value === null ? 'bilinmir' : Math.round(value)} <AppText variant="caption">/ {target} {unit}</AppText>
        </AppText>
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: colors['primary-soft'], overflow: 'hidden' }}>
        {min !== null && max !== null && min !== max && (
          <View style={{ position: 'absolute', left: pct(min), width: `${((max - min) / top) * 100}%`, top: 0, bottom: 0, backgroundColor: colors['success-soft'] }} />
        )}
        {value !== null && <View style={{ width: pct(value), height: 10, borderRadius: 5, backgroundColor: over ? colors.danger : colors.success }} />}
        {max !== null && <View style={{ position: 'absolute', left: pct(max), top: 0, bottom: 0, width: 2, backgroundColor: colors.muted }} />}
      </View>
    </View>
  );
}


/** Seven daily bars (oldest → today) with an optional target line. */
export function WeekBars({ days, target, unit, tone = 'info' }: { days: Array<{ date: string; value: number }>; target: number | null; unit: string; tone?: Tone }) {
  const { colors } = useTheme();
  const top = Math.max(target ?? 0, ...days.map((d) => d.value), 1) * 1.1;
  const H = 120;
  return (
    <View className="gap-2">
      <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        {target !== null && <View style={{ position: 'absolute', left: 0, right: 0, bottom: (target / top) * H, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted }} />}
        {days.map((d, i) => (
          <View key={d.date} style={{ flex: 1, height: Math.max((d.value / top) * H, d.value > 0 ? 4 : 2), borderRadius: 8, backgroundColor: i === days.length - 1 ? colors[tone] : colors[SOFT[tone]] }} />
        ))}
      </View>
      <View className="flex-row" style={{ gap: 8 }}>
        {days.map((d) => (
          <AppText key={d.date} variant="caption" className="flex-1 text-center text-xs">
            {tr('common.weekdaysShort').split(',')[new Date(`${d.date}T12:00:00Z`).getUTCDay()]}
          </AppText>
        ))}
      </View>
      {target !== null && <AppText variant="caption">{tr('common.chartTarget', { target, unit })}</AppText>}
    </View>
  );
}
