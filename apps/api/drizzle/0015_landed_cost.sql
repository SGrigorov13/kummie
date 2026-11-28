ALTER TABLE "batches" ADD COLUMN "transport_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "batches" ADD COLUMN "duty_cents" integer DEFAULT 0 NOT NULL;