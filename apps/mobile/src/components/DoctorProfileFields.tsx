import { View } from 'react-native';
import { MAX_WORKPLACES } from '@clinic/domain';
import { AppText, Button, TextField } from './ui';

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
  const setWorkplace = (i: number, patch: Partial<WorkplaceForm>) =>
    onChange({ ...value, workplaces: value.workplaces.map((w, j) => (j === i ? { ...w, ...patch } : w)) });

  return (
    <View className="gap-4">
      <TextField
        label="Ad, soyad"
        value={value.fullName}
        onChangeText={(fullName) => onChange({ ...value, fullName })}
        error={errors.fullName}
        placeholder="Dr. Leyla Əliyeva"
        autoComplete="name"
      />
      <TextField
        label="Uzmanlıq dərəcəsi"
        value={value.degree}
        onChangeText={(degree) => onChange({ ...value, degree })}
        error={errors.degree}
        placeholder="məs. Ali kateqoriyalı həkim"
      />
      <TextField
        label="İxtisas"
        value={value.specialty}
        onChangeText={(specialty) => onChange({ ...value, specialty })}
        error={errors.specialty}
        placeholder="məs. Nefroloq"
      />

      {value.workplaces.map((w, i) => (
        <View key={i} className="gap-3 rounded-xl border border-border p-3">
          <View className="flex-row items-center justify-between">
            <AppText variant="label">{i === 0 ? 'Əsas iş yeri' : `Əlavə iş yeri ${i}`}</AppText>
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
            label="Klinika"
            value={w.clinicName}
            onChangeText={(clinicName) => setWorkplace(i, { clinicName })}
            error={errors[`workplaces.${i}.clinicName`]}
            placeholder="Klinikanın adı"
          />
          <TextField
            label="Qəbul saatları (istəyə bağlı)"
            value={w.receptionHours}
            onChangeText={(receptionHours) => setWorkplace(i, { receptionHours })}
            error={errors[`workplaces.${i}.receptionHours`]}
            placeholder="məs. B.e.–Cümə 09:00–13:00"
          />
        </View>
      ))}
      {errors.workplaces && <AppText className="text-sm text-danger">{errors.workplaces}</AppText>}

      {value.workplaces.length < MAX_WORKPLACES && (
        <Button
          title="+ Başqa iş yeri əlavə et"
          variant="secondary"
          onPress={() => onChange({ ...value, workplaces: [...value.workplaces, { clinicName: '', receptionHours: '' }] })}
        />
      )}
    </View>
  );
}
