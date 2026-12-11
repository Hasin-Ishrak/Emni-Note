ALTER TYPE "public"."user_role" ADD VALUE 'MODERATOR' BEFORE 'ADMIN';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "timezone" SET DEFAULT 'Asia/Dhaka';--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "hidden_by" uuid;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "hidden_reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "trusted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "approved_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_hidden_by_users_id_fk" FOREIGN KEY ("hidden_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_hidden_idx" ON "notes" USING btree ("hidden_at") WHERE "notes"."hidden_at" is not null;--> statement-breakpoint
-- Backfill: timezone is now derived from city and country. Rows with no usable zone, and rows
-- still on the old 'UTC' default with no country, fall back to the Asia/Dhaka default.
UPDATE "users" SET "timezone" = 'Asia/Dhaka' WHERE "timezone" IS NULL OR btrim("timezone") = '' OR ("country" IS NULL AND "timezone" = 'UTC');
