CREATE TYPE "public"."lab_source" AS ENUM('manual_entry', 'clinician_entry', 'imported_report');--> statement-breakpoint
CREATE TABLE "lab_result_verifications" (
	"lab_result_id" uuid PRIMARY KEY NOT NULL,
	"verified_by" uuid NOT NULL,
	"verified_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lab_results" ADD COLUMN "reference_low" numeric(10, 4);--> statement-breakpoint
ALTER TABLE "lab_results" ADD COLUMN "reference_high" numeric(10, 4);--> statement-breakpoint
ALTER TABLE "lab_results" ADD COLUMN "source" "lab_source" DEFAULT 'manual_entry' NOT NULL;--> statement-breakpoint
ALTER TABLE "lab_results" ADD COLUMN "entered_by" uuid;--> statement-breakpoint
ALTER TABLE "lab_result_verifications" ADD CONSTRAINT "lab_result_verifications_lab_result_id_lab_results_id_fk" FOREIGN KEY ("lab_result_id") REFERENCES "public"."lab_results"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_result_verifications" ADD CONSTRAINT "lab_result_verifications_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_entered_by_users_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;