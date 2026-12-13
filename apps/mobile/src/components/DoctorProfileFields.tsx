import { View } from 'react-native';
import { MAX_WORKPLACES } from '@clinic/domain';
import { AppText, Button, TextField } from './ui';
import { useI18n } from '../i18n/I18nProvider';

export type WorkplaceForm = { clinicName: string; receptionHours: string };
export type DoctorProfileForm = { fullName: string; degree: string; specialty: string; workplaces: WorkplaceForm[] };

export const emptyDoctorProfile = (): DoctorProfileForm => ({
  fullName: '',
  degree: '',
  specialty: '',
  workplaces: [{ clinicName: '', receptionHours: '' }],
});

type Props = {
  value: DoctorProfileForm;
  onChange: (next: DoctorProfileForm) => void;
  /** Keys like `fullName`, `workplaces.0.clinicName` (from fieldErrors). */
  errors: Record<string, string>;
};

/** Doctor profile inputs: shared by registration and the doctor's profile screen. */
export function DoctorProfileFields({ value, onChange, errors }: Props) {
  const { t } = useI18n();
  const setWorkplace = (i: number, patch: Partial<WorkplaceForm>) =>
    onChange({ ...value, workplaces: value.workplaces.map((w, j) => (j === i ? { ...w, ...patch } : w)) });

  return (
    <View className="gap-4">
      <TextField
        label={t('doctorProfile.fullName')}
        value={value.fullName}
        onChangeText={(fullName) => onChange({ ...value, fullName })}
        error={errors.fullName}
        placeholder={t('doctorProfile.fullNamePlaceholder')}
        autoComplete="name"
      />
      <TextField
        label={t('doctorProfile.degree')}
        value={value.degree}
        onChangeText={(degree) => onChange({ ...value, degree })}
        error={errors.degree}
        placeholder={t('doctorProfile.degreePlaceholder')}
      />
      <TextField
        label={t('doctorProfile.specialty')}
        value={value.specialty}
        onChangeText={(specialty) => onChange({ ...value, specialty })}
        error={errors.specialty}
        placeholder={t('doctorProfile.specialtyPlaceholder')}
      />

      {value.workplaces.map((w, i) => (
        <View key={i} className="gap-3 rounded-xl border border-border p-3">
          <View className="flex-row items-center justify-between">
            <AppText variant="label">{i === 0 ? t('doctorProfile.mainWorkplace') : t('doctorProfile.extraWorkplace', { n: i })}</AppText>
            {i > 0 && (
              <AppText
                className="font-semibold text-danger"
                onPress={() => onChange({ ...value, workplaces: value.workplaces.filter((_, j) => j !== i) })}
              >
                Sil
              </AppText>
            )}
          </View>
          <TextField
            label={t('doctorProfile.clinic')}
            value={w.clinicName}
            onChangeText={(clinicName) => setWorkplace(i, { clinicName })}
            error={errors[`workplaces.${i}.clinicName`]}
            placeholder={t('doctorProfile.clinicPlaceholder')}
          />
          <TextField
            label={t('doctorProfile.hours')}
            value={w.receptionHours}
            onChangeText={(receptionHours) => setWorkplace(i, { receptionHours })}
            error={errors[`workplaces.${i}.receptionHours`]}
            placeholder={t('doctorProfile.hoursPlaceholder')}
          />
        </View>
      ))}
      {errors.workplaces && <AppText className="text-sm text-danger">{errors.workplaces}</AppText>}

      {value.workplaces.length < MAX_WORKPLACES && (
        <Button
          title={t('doctorProfile.addWorkplace')}
          variant="secondary"
          onPress={() => onChange({ ...value, workplaces: [...value.workplaces, { clinicName: '', receptionHours: '' }] })}
        />
      )}
    </View>
  );
}
