CREATE TYPE "public"."customer_list_kind" AS ENUM('wishlist', 'owned', 'follow');--> statement-breakpoint
CREATE TABLE "customer_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"kind" "customer_list_kind" NOT NULL,
	"item_id" text NOT NULL,
	"last_available" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_lists" ADD CONSTRAINT "customer_lists_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_lists_item_unique" ON "customer_lists" USING btree ("customer_id","kind","item_id");--> statement-breakpoint
CREATE INDEX "customer_lists_kind_idx" ON "customer_lists" USING btree ("kind");