CREATE TYPE "public"."food_log_source" AS ENUM('manual', 'plan');--> statement-breakpoint
CREATE TYPE "public"."meal_type" AS ENUM('breakfast', 'lunch', 'dinner', 'snack');--> statement-breakpoint
CREATE TYPE "public"."portion_unit" AS ENUM('serving', 'g');--> statement-breakpoint
CREATE TABLE "food_log_voids" (
	"entry_id" uuid NOT NULL,
	"voided_by" uuid NOT NULL,
	"voided_at" timestamp with time zone NOT NULL,
	CONSTRAINT "food_log_voids_entry_id_pk" PRIMARY KEY("entry_id")
);
--> statement-breakpoint
CREATE TABLE "food_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"eaten_at" timestamp with time zone NOT NULL,
	"meal_type" "meal_type" NOT NULL,
	"ref" varchar(80) NOT NULL,
	"names" jsonb NOT NULL,
	"amount" real NOT NULL,
	"unit" "portion_unit" NOT NULL,
	"values" jsonb NOT NULL,
	"source" "food_log_source" NOT NULL,
	"plan_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "food_log_voids" ADD CONSTRAINT "food_log_voids_entry_id_food_logs_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."food_logs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_log_voids" ADD CONSTRAINT "food_log_voids_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "food_logs_patient_eaten_idx" ON "food_logs" USING btree ("patient_id","eaten_at");