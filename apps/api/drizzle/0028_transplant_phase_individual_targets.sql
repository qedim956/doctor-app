CREATE TYPE "public"."individual_target_nutrient" AS ENUM('protein', 'energy');--> statement-breakpoint
CREATE TYPE "public"."transplant_phase" AS ENUM('early', 'stable', 'dysfunction', 'unknown');--> statement-breakpoint
CREATE TABLE "individual_nutrient_targets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"nutrient" "individual_target_nutrient" NOT NULL,
	"min_per_kg" numeric(5, 2),
	"max_per_kg" numeric(5, 2),
	"note" text,
	"prescribed_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transplant_phases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"phase" "transplant_phase" NOT NULL,
	"note" text,
	"set_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "individual_nutrient_targets" ADD CONSTRAINT "individual_nutrient_targets_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "individual_nutrient_targets" ADD CONSTRAINT "individual_nutrient_targets_prescribed_by_users_id_fk" FOREIGN KEY ("prescribed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transplant_phases" ADD CONSTRAINT "transplant_phases_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transplant_phases" ADD CONSTRAINT "transplant_phases_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "individual_nutrient_targets_patient_idx" ON "individual_nutrient_targets" USING btree ("patient_id","nutrient","created_at");--> statement-breakpoint
CREATE INDEX "transplant_phases_patient_idx" ON "transplant_phases" USING btree ("patient_id","created_at");