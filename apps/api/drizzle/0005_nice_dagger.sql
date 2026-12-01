CREATE TYPE "public"."questionnaire_status" AS ENUM('draft', 'approved');--> statement-breakpoint
CREATE TABLE "questionnaire_answers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"field_key" varchar(128) NOT NULL,
	"answer" jsonb NOT NULL,
	"answered_by" uuid NOT NULL,
	"answered_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "questionnaire_schemas" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" varchar(64) NOT NULL,
	"version" integer NOT NULL,
	"status" "questionnaire_status" NOT NULL,
	"source" text NOT NULL,
	"approved_by" text,
	"approved_at" date,
	"definition" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "questionnaire_schemas_key_version_unique" UNIQUE("key","version"),
	CONSTRAINT "questionnaire_schemas_approval" CHECK ("questionnaire_schemas"."status" = 'draft' OR ("questionnaire_schemas"."approved_by" IS NOT NULL AND "questionnaire_schemas"."approved_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_version_id_questionnaire_schemas_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."questionnaire_schemas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "questionnaire_answers_patient_version_field_idx" ON "questionnaire_answers" USING btree ("patient_id","version_id","field_key","answered_at");