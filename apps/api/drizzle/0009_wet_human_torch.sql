CREATE TYPE "public"."link_request_status" AS ENUM('pending', 'accepted', 'declined', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."doctor_patient_link_source" ADD VALUE 'patient_request';--> statement-breakpoint
CREATE TABLE "doctor_link_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"doctor_user_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"status" "link_request_status" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid
);
--> statement-breakpoint
CREATE TABLE "doctor_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"full_name" varchar(200) NOT NULL,
	"specialty" varchar(100) NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "doctor_link_requests" ADD CONSTRAINT "doctor_link_requests_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doctor_link_requests" ADD CONSTRAINT "doctor_link_requests_doctor_user_id_users_id_fk" FOREIGN KEY ("doctor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doctor_link_requests" ADD CONSTRAINT "doctor_link_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doctor_link_requests" ADD CONSTRAINT "doctor_link_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doctor_profiles" ADD CONSTRAINT "doctor_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "doctor_link_requests_pending_unique" ON "doctor_link_requests" USING btree ("patient_id","doctor_user_id") WHERE "doctor_link_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "doctor_link_requests_doctor_status_idx" ON "doctor_link_requests" USING btree ("doctor_user_id","status");