ALTER TABLE "reviews" DROP CONSTRAINT "reviews_message_length";--> statement-breakpoint
ALTER TABLE "reviews" ALTER COLUMN "message" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profession" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "details" text;