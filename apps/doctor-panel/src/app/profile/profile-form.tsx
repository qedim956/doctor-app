'use client';

import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { type DoctorProfileData, type DoctorProfileInput, doctorProfileSchema, MAX_WORKPLACES } from '@clinic/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { saveProfileAction } from '../actions';

const FIELDS = ['fullName', 'degree', 'specialty', 'workplaces'] as const;
const isField = (f: string): f is (typeof FIELDS)[number] => FIELDS.some((x) => x === f);

export function ProfileForm({ initial }: { initial: DoctorProfileInput | null }) {
  const form = useForm<DoctorProfileInput, unknown, DoctorProfileData>({
    resolver: zodResolver(doctorProfileSchema),
    defaultValues: initial ?? { fullName: '', degree: '', specialty: '', workplaces: [{ clinicName: '', receptionHours: '' }] },
  });
  const {
    handleSubmit,
    register,
    control,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = form;
  const workplaces = useFieldArray({ control, name: 'workplaces' });

  const onSubmit = async (values: DoctorProfileData) => {
    const result = await saveProfileAction(values);
    if (result.ok) return;
    const fieldErrors = Object.entries(result.fieldErrors ?? {});
    for (const [field, message] of fieldErrors) if (isField(field)) form.setError(field, { message });
    if (fieldErrors.length === 0) form.setError('root', { message: result.message });
  };

  const text = (id: 'fullName' | 'degree' | 'specialty', label: string, placeholder: string) => (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} placeholder={placeholder} {...register(id)} aria-invalid={!!errors[id]} />
      {errors[id] && <p className="text-sm text-destructive">{errors[id]?.message}</p>}
    </div>
  );

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
      {text('fullName', 'Ad, soyad (xəstələr görəcək)', 'Dr. Leyla Əliyeva')}
      {text('degree', 'Uzmanlıq dərəcəsi', 'Ali kateqoriyalı həkim')}
      {text('specialty', 'İxtisas', 'Nefroloq')}

      {workplaces.fields.map((field, i) => (
        <fieldset key={field.id} className="grid gap-2 rounded-md border p-3">
          <legend className="px-1 text-sm">{i === 0 ? 'Əsas iş yeri' : `Əlavə iş yeri ${i}`}</legend>
          <Input placeholder="Klinika" {...register(`workplaces.${i}.clinicName`)} />
          {errors.workplaces?.[i]?.clinicName && (
            <p className="text-sm text-destructive">{errors.workplaces[i]?.clinicName?.message}</p>
          )}
          <Input placeholder="Qəbul saatları (istəyə bağlı)" {...register(`workplaces.${i}.receptionHours`)} />
          {i > 0 && (
            <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => workplaces.remove(i)}>
              Sil
            </Button>
          )}
        </fieldset>
      ))}
      {workplaces.fields.length < MAX_WORKPLACES && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => workplaces.append({ clinicName: '', receptionHours: '' })}
        >
          + Başqa iş yeri
        </Button>
      )}

      {errors.root && <p className="text-sm text-destructive">{errors.root.message}</p>}
      {isSubmitSuccessful && !errors.root && <p className="text-sm text-muted-foreground">Yadda saxlanıldı.</p>}
      <Button type="submit" disabled={isSubmitting} className="justify-self-start">
        {isSubmitting ? 'Saxlanılır...' : 'Yadda saxla'}
      </Button>
    </form>
  );
}
