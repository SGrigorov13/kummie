ALTER TABLE "order_lines" ADD COLUMN "kummies_cost" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "exchange_only" boolean DEFAULT false NOT NULL;