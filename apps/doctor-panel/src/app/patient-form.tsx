"use client";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { createPatientSchema, type CreatePatientInput } from "@clinic/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createPatientAction } from "./actions";

const FIELDS = ["fullName", "birthDate", "sex"] as const;
const isField = (f: string): f is (typeof FIELDS)[number] => FIELDS.some((x) => x === f);

export function PatientForm() {
  const form = useForm<CreatePatientInput>({
    resolver: zodResolver(createPatientSchema),
    defaultValues: {
      fullName: "",
      birthDate: "",
      sex: undefined,
    },
  });

  const { handleSubmit, control, formState: { errors, isSubmitting } } = form;

  const onSubmit = async (values: CreatePatientInput) => {
    const result = await createPatientAction(values); // the action refreshes the list
    if (result.ok) {
      form.reset();
      return;
    }
    const fieldErrors = Object.entries(result.fieldErrors ?? {});
    for (const [field, message] of fieldErrors) {
      if (isField(field)) form.setError(field, { message });
    }
    if (fieldErrors.length === 0) form.setError("root", { message: result.message });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Yeni xəstə</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          <div className="grid gap-2">
            <Label htmlFor="fullName">Ad, soyad</Label>
            <Input id="fullName" {...form.register('fullName')} aria-invalid={!!errors.fullName} />
            {errors.fullName && <p className="text-sm text-destructive">{errors.fullName.message}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="birthDate">Doğum tarixi</Label>
            <Input id="birthDate" type="date" {...form.register('birthDate')} aria-invalid={!!errors.birthDate} />
            {errors.birthDate && <p className="text-sm text-destructive">{errors.birthDate.message}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sex">Cins</Label>
            <Controller
              control={control}
              name="sex"
              render={({ field }) => (
                <Select value={field.value ?? ''} onValueChange={field.onChange}>
                  <SelectTrigger id="sex" aria-invalid={!!errors.sex}>
                    <SelectValue placeholder="Seçin" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">Kişi</SelectItem>
                    <SelectItem value="female">Qadın</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            {errors.sex && <p className="text-sm text-destructive">{errors.sex.message}</p>}
          </div>

          {errors.root && <p className="text-sm text-destructive">{errors.root.message}</p>}

          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Göndərilir...' : 'Əlavə et'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
