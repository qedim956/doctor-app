CREATE TYPE "public"."fluid_source" AS ENUM('drink', 'food');--> statement-breakpoint
CREATE TABLE "fluid_intake_voids" (
	"intake_id" uuid PRIMARY KEY NOT NULL,
	"voided_by" uuid NOT NULL,
	"voided_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fluid_intakes" ADD COLUMN "source" "fluid_source" DEFAULT 'drink' NOT NULL;--> statement-breakpoint
ALTER TABLE "fluid_intake_voids" ADD CONSTRAINT "fluid_intake_voids_intake_id_fluid_intakes_id_fk" FOREIGN KEY ("intake_id") REFERENCES "public"."fluid_intakes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fluid_intake_voids" ADD CONSTRAINT "fluid_intake_voids_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;