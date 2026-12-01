CREATE TABLE "dialysis_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"entered_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"session_date" date NOT NULL,
	"pre_weight_kg" numeric(5, 2) NOT NULL,
	"post_weight_kg" numeric(5, 2)
);
--> statement-breakpoint
CREATE TABLE "dry_weight_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"entered_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"weight_kg" numeric(5, 2) NOT NULL,
	"effective_from" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "urine_output_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"entered_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"volume_ml" integer NOT NULL,
	"period_hours" integer NOT NULL,
	"measured_on" date NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dialysis_sessions" ADD CONSTRAINT "dialysis_sessions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dialysis_sessions" ADD CONSTRAINT "dialysis_sessions_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dry_weight_records" ADD CONSTRAINT "dry_weight_records_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dry_weight_records" ADD CONSTRAINT "dry_weight_records_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "urine_output_records" ADD CONSTRAINT "urine_output_records_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "urine_output_records" ADD CONSTRAINT "urine_output_records_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dialysis_sessions_patient_date_idx" ON "dialysis_sessions" USING btree ("patient_id","session_date","created_at");--> statement-breakpoint
CREATE INDEX "dry_weight_records_patient_idx" ON "dry_weight_records" USING btree ("patient_id","effective_from");--> statement-breakpoint
CREATE INDEX "urine_output_records_patient_idx" ON "urine_output_records" USING btree ("patient_id","measured_on");