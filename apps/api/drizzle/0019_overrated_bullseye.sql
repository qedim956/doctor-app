CREATE TYPE "public"."meal_plan_decision" AS ENUM('approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."meal_plan_generation" AS ENUM('generating', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."meal_plan_outcome" AS ENUM('passed', 'failed', 'requires_review', 'incomplete_data');--> statement-breakpoint
CREATE TABLE "meal_plan_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"decision" "meal_plan_decision" NOT NULL,
	"note" text,
	"reviewed_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"generation" "meal_plan_generation" NOT NULL,
	"error_code" varchar(64),
	"outcome" "meal_plan_outcome",
	"plan" jsonb,
	"resolved" jsonb,
	"totals" jsonb,
	"findings" jsonb,
	"targets" jsonb NOT NULL,
	"model" varchar(64),
	"prompt_version" varchar(32) NOT NULL,
	"schema_version" integer NOT NULL,
	"validation_ruleset_version" integer NOT NULL,
	"attempts" integer NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"created_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "meal_plan_reviews" ADD CONSTRAINT "meal_plan_reviews_plan_id_meal_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."meal_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plan_reviews" ADD CONSTRAINT "meal_plan_reviews_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plans" ADD CONSTRAINT "meal_plans_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plans" ADD CONSTRAINT "meal_plans_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meal_plan_reviews_plan_idx" ON "meal_plan_reviews" USING btree ("plan_id","created_at");--> statement-breakpoint
CREATE INDEX "meal_plans_patient_idx" ON "meal_plans" USING btree ("patient_id","created_at");