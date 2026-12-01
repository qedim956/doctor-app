CREATE TYPE "public"."audit_outcome" AS ENUM('success', 'failure', 'denied');--> statement-breakpoint
CREATE TYPE "public"."doctor_patient_link_source" AS ENUM('registered_by_doctor', 'migration_backfill');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"actor_user_id" uuid,
	"actor_role" varchar(32),
	"action" varchar(64) NOT NULL,
	"patient_id" uuid,
	"outcome" "audit_outcome" NOT NULL,
	"status_code" integer,
	"route" varchar(200) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "doctor_patient_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"doctor_user_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"source" "doctor_patient_link_source" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "doctor_patient_links" ADD CONSTRAINT "doctor_patient_links_doctor_user_id_users_id_fk" FOREIGN KEY ("doctor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doctor_patient_links" ADD CONSTRAINT "doctor_patient_links_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_patient_at_idx" ON "audit_logs" USING btree ("patient_id","at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_at_idx" ON "audit_logs" USING btree ("actor_user_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "doctor_patient_links_active_unique" ON "doctor_patient_links" USING btree ("doctor_user_id","patient_id") WHERE "doctor_patient_links"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "doctor_patient_links_patient_idx" ON "doctor_patient_links" USING btree ("patient_id");--> statement-breakpoint
-- Backfill (CLAUDE.md §5): records created before access control had no owning doctor.
-- Only local development databases exist at this point, so every existing patient is
-- linked to every existing doctor, marked as 'migration_backfill'.
INSERT INTO "doctor_patient_links" ("id", "doctor_user_id", "patient_id", "source", "created_at")
SELECT gen_random_uuid(), u."id", p."id", 'migration_backfill', now()
FROM "users" u CROSS JOIN "patients" p
WHERE u."role" = 'doctor' AND p."deleted_at" IS NULL;
