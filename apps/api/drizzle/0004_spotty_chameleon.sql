CREATE TYPE "public"."attachment_status" AS ENUM('UPLOADED', 'VERIFIED', 'FAILED');--> statement-breakpoint
CREATE TABLE "note_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"note_id" uuid NOT NULL,
	"public_id" text NOT NULL,
	"url" text NOT NULL,
	"format" text NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"original_name" text,
	"position" integer NOT NULL,
	"status" "attachment_status" DEFAULT 'UPLOADED' NOT NULL,
	"error_code" text,
	"error_detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notes" DROP CONSTRAINT "notes_queue_position_range";--> statement-breakpoint
DROP INDEX "publish_jobs_bull_id_unique";--> statement-breakpoint
ALTER TABLE "notes" ALTER COLUMN "queue_position" SET DATA TYPE integer;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "last_error_code" text;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "announced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "publish_jobs" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "publish_jobs" ADD COLUMN "error_code" text;--> statement-breakpoint
ALTER TABLE "publish_jobs" ADD COLUMN "attachment_name" text;--> statement-breakpoint
ALTER TABLE "publish_jobs" ADD COLUMN "attempt_log" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "publish_jobs" ADD COLUMN "dispatched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "note_attachments" ADD CONSTRAINT "note_attachments_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_attachments_note_idx" ON "note_attachments" USING btree ("note_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "note_attachments_public_id_unique" ON "note_attachments" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX "notes_unannounced_idx" ON "notes" USING btree ("published_at") WHERE "notes"."status" = 'PUBLISHED' and "notes"."announced_at" is null;--> statement-breakpoint
CREATE INDEX "publish_jobs_bull_id_idx" ON "publish_jobs" USING btree ("bull_job_id");--> statement-breakpoint
CREATE INDEX "publish_jobs_batch_idx" ON "publish_jobs" USING btree ("batch_id");--> statement-breakpoint
-- Hand edit: notes already live before this migration count as announced, so the first
-- announce cron run does not broadcast old posts.
UPDATE "notes" SET "announced_at" = now() WHERE "status" = 'PUBLISHED' AND "announced_at" IS NULL;
