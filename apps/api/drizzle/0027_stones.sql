CREATE TABLE "stone_findings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"finding" varchar(32) NOT NULL,
	"present" boolean NOT NULL,
	"set_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stone_urine_panels" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"entered_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"collected_on" date NOT NULL,
	"volume_ml" numeric(7, 0),
	"calcium_mmol" numeric(8, 3),
	"oxalate_mmol" numeric(8, 3),
	"uric_acid_mmol" numeric(8, 3),
	"citrate_mmol" numeric(8, 3),
	"magnesium_mmol" numeric(8, 3),
	"sodium_mmol" numeric(8, 3),
	"phosphate_mmol" numeric(8, 3),
	"cystine_mmol" numeric(8, 3),
	"ph" numeric(4, 2)
);
--> statement-breakpoint
ALTER TABLE "stone_findings" ADD CONSTRAINT "stone_findings_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stone_findings" ADD CONSTRAINT "stone_findings_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stone_urine_panels" ADD CONSTRAINT "stone_urine_panels_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stone_urine_panels" ADD CONSTRAINT "stone_urine_panels_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stone_findings_patient_idx" ON "stone_findings" USING btree ("patient_id","finding","created_at");--> statement-breakpoint
CREATE INDEX "stone_urine_panels_patient_idx" ON "stone_urine_panels" USING btree ("patient_id","collected_on");