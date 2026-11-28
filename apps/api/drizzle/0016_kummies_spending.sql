ALTER TYPE "public"."kummies_entry" ADD VALUE 'restore';--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_total";--> statement-breakpoint
DROP INDEX "kummies_ledger_order_kind_unique";--> statement-breakpoint
ALTER TABLE "kummies_ledger" ADD COLUMN "ref" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_lines" ADD COLUMN "discount_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "kummies_spent" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "kummies_discount_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "kummies_ledger_order_kind_ref_unique" ON "kummies_ledger" USING btree ("order_id","kind","ref");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_total" CHECK ("orders"."total_cents" = "orders"."goods_cents" + "orders"."shipping_cents" - "orders"."kummies_discount_cents" and "orders"."total_cents" > 0);