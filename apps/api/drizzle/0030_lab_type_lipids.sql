ALTER TYPE "public"."lab_type" ADD VALUE 'total_cholesterol' BEFORE 'uric_acid';--> statement-breakpoint
ALTER TYPE "public"."lab_type" ADD VALUE 'ldl_cholesterol' BEFORE 'uric_acid';--> statement-breakpoint
ALTER TYPE "public"."lab_type" ADD VALUE 'hdl_cholesterol' BEFORE 'uric_acid';--> statement-breakpoint
ALTER TYPE "public"."lab_type" ADD VALUE 'triglycerides' BEFORE 'uric_acid';