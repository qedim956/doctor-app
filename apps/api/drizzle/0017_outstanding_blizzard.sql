CREATE TYPE "public"."recipe_category" AS ENUM('main', 'soup', 'salad', 'pastry', 'dessert', 'side', 'breakfast');--> statement-breakpoint
CREATE TYPE "public"."recipe_status" AS ENUM('draft', 'approved');--> statement-breakpoint
CREATE TABLE "recipe_ingredients" (
	"recipe_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"food_id" uuid NOT NULL,
	"grams" numeric(8, 1) NOT NULL,
	CONSTRAINT "recipe_ingredients_recipe_id_position_pk" PRIMARY KEY("recipe_id","position")
);
--> statement-breakpoint
CREATE TABLE "recipe_translations" (
	"recipe_id" uuid NOT NULL,
	"language" "language" NOT NULL,
	"name" varchar(200) NOT NULL,
	CONSTRAINT "recipe_translations_recipe_id_language_pk" PRIMARY KEY("recipe_id","language")
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" varchar(64) NOT NULL,
	"version" integer NOT NULL,
	"status" "recipe_status" NOT NULL,
	"source" text NOT NULL,
	"approved_by" text,
	"category" "recipe_category" NOT NULL,
	"servings" integer NOT NULL,
	"water_ml" integer,
	"cooked_weight_g" numeric(8, 1),
	"preparation" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "recipes_key_version_unique" UNIQUE("key","version")
);
--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_food_id_food_items_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_translations" ADD CONSTRAINT "recipe_translations_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE no action ON UPDATE no action;