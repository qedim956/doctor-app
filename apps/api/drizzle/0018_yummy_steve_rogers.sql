CREATE TYPE "public"."prescribed_nutrient" AS ENUM('potassium', 'phosphorus');--> statement-breakpoint
CREATE TABLE "nutrient_prescriptions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"nutrient" "prescribed_nutrient" NOT NULL,
	"max_mg" integer,
	"prescribed_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nutrient_prescriptions" ADD CONSTRAINT "nutrient_prescriptions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutrient_prescriptions" ADD CONSTRAINT "nutrient_prescriptions_prescribed_by_users_id_fk" FOREIGN KEY ("prescribed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "nutrient_prescriptions_patient_idx" ON "nutrient_prescriptions" USING btree ("patient_id","nutrient","created_at");