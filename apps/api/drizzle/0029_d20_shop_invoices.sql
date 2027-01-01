ALTER TABLE "customers" ADD COLUMN "saved_invoices" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "release_date" date;