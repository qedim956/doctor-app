CREATE TABLE "fluid_intakes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"amount_ml" integer NOT NULL,
	"consumed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fluid_intakes_amount_ml_range" CHECK ("fluid_intakes"."amount_ml" BETWEEN 1 AND 2000)
);
--> statement-breakpoint
ALTER TABLE "fluid_intakes" ADD CONSTRAINT "fluid_intakes_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fluid_intakes_patient_consumed_idx" ON "fluid_intakes" USING btree ("patient_id","consumed_at");