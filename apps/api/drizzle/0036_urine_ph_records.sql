CREATE TABLE "urine_ph_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"entered_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"value" numeric(3, 1) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "urine_ph_records" ADD CONSTRAINT "urine_ph_records_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "urine_ph_records" ADD CONSTRAINT "urine_ph_records_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "urine_ph_records_patient_idx" ON "urine_ph_records" USING btree ("patient_id","measured_at");