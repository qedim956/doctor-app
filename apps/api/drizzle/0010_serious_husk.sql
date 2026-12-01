CREATE TYPE "public"."doctor_approval_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "doctor_workplaces" (
	"doctor_user_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"clinic_name" varchar(200) NOT NULL,
	"reception_hours" varchar(200),
	CONSTRAINT "doctor_workplaces_doctor_user_id_position_pk" PRIMARY KEY("doctor_user_id","position")
);
--> statement-breakpoint
ALTER TABLE "doctor_profiles" ADD COLUMN "degree" varchar(100);--> statement-breakpoint
ALTER TABLE "doctor_profiles" ADD COLUMN "approval_status" "doctor_approval_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "doctor_profiles" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
-- Existing profiles belong to doctors created by the operator (create-doctor CLI), so they
-- count as approved; their degree was never asked and is marked as not given.
UPDATE "doctor_profiles" SET "degree" = '-', "approval_status" = 'approved', "approved_at" = now();--> statement-breakpoint
ALTER TABLE "doctor_profiles" ALTER COLUMN "degree" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "doctor_workplaces" ADD CONSTRAINT "doctor_workplaces_doctor_user_id_doctor_profiles_user_id_fk" FOREIGN KEY ("doctor_user_id") REFERENCES "public"."doctor_profiles"("user_id") ON DELETE no action ON UPDATE no action;