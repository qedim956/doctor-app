CREATE TABLE "meal_plan_swaps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"day" integer NOT NULL,
	"meal_index" integer NOT NULL,
	"from_dish_id" varchar(64),
	"to_dish_id" varchar(64) NOT NULL,
	"portion" real NOT NULL,
	"plan_meal" jsonb NOT NULL,
	"resolved_meal" jsonb NOT NULL,
	"outcome" "meal_plan_outcome" NOT NULL,
	"totals" jsonb NOT NULL,
	"findings" jsonb NOT NULL,
	"swapped_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meal_plan_swaps" ADD CONSTRAINT "meal_plan_swaps_plan_id_meal_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."meal_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plan_swaps" ADD CONSTRAINT "meal_plan_swaps_swapped_by_users_id_fk" FOREIGN KEY ("swapped_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meal_plan_swaps_plan_idx" ON "meal_plan_swaps" USING btree ("plan_id","created_at");