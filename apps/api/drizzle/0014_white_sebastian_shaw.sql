CREATE TYPE "public"."fluid_prescription_kind" AS ENUM('minimum', 'maximum', 'cleared');--> statement-breakpoint
CREATE TABLE "fluid_prescriptions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"kind" "fluid_prescription_kind" NOT NULL,
	"ml" integer,
	"note" text,
	"prescribed_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fluid_prescriptions" ADD CONSTRAINT "fluid_prescriptions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fluid_prescriptions" ADD CONSTRAINT "fluid_prescriptions_prescribed_by_users_id_fk" FOREIGN KEY ("prescribed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fluid_prescriptions_patient_created_idx" ON "fluid_prescriptions" USING btree ("patient_id","created_at");