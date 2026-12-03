CREATE TYPE "public"."food_category" AS ENUM('grains', 'bread', 'meat', 'fish', 'eggs', 'dairy', 'fats', 'vegetables', 'herbs', 'legumes', 'fruits', 'dried_fruits', 'nuts', 'sweets', 'beverages', 'spices');--> statement-breakpoint
CREATE TYPE "public"."food_state" AS ENUM('raw', 'cooked', 'dry', 'prepared');--> statement-breakpoint
CREATE TYPE "public"."food_verification_status" AS ENUM('pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."language" AS ENUM('az', 'ru', 'en');--> statement-breakpoint
CREATE TABLE "food_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" varchar(64) NOT NULL,
	"source" varchar(120) NOT NULL,
	"source_version" varchar(60) NOT NULL,
	"source_food_id" integer NOT NULL,
	"source_description" text NOT NULL,
	"category" "food_category" NOT NULL,
	"state" "food_state" NOT NULL,
	"verification_status" "food_verification_status" DEFAULT 'pending' NOT NULL,
	"verified_by" text,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "food_items_source_food_unique" UNIQUE("source","source_version","source_food_id"),
	CONSTRAINT "food_items_key_version_unique" UNIQUE("key","source_version")
);
--> statement-breakpoint
CREATE TABLE "food_nutrients" (
	"food_id" uuid NOT NULL,
	"nutrient" varchar(32) NOT NULL,
	"amount_per_100g" numeric(12, 4) NOT NULL,
	"unit" varchar(8) NOT NULL,
	CONSTRAINT "food_nutrients_food_id_nutrient_pk" PRIMARY KEY("food_id","nutrient")
);
--> statement-breakpoint
CREATE TABLE "food_translations" (
	"food_id" uuid NOT NULL,
	"language" "language" NOT NULL,
	"name" varchar(200) NOT NULL,
	CONSTRAINT "food_translations_food_id_language_pk" PRIMARY KEY("food_id","language")
);
--> statement-breakpoint
ALTER TABLE "food_nutrients" ADD CONSTRAINT "food_nutrients_food_id_food_items_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_translations" ADD CONSTRAINT "food_translations_food_id_food_items_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food_items"("id") ON DELETE no action ON UPDATE no action;