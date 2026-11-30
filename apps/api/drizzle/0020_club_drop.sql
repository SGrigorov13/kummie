CREATE TABLE "club_drop_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drop_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"kummies_price" integer NOT NULL,
	"unit_limit" integer NOT NULL,
	CONSTRAINT "club_drop_items_positive" CHECK ("club_drop_items"."kummies_price" > 0 and "club_drop_items"."unit_limit" > 0)
);
--> statement-breakpoint
CREATE TABLE "club_drops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"token" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"email_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "carts" ADD COLUMN "club_drop_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "club_drop_id" uuid;--> statement-breakpoint
ALTER TABLE "club_drop_items" ADD CONSTRAINT "club_drop_items_drop_id_club_drops_id_fk" FOREIGN KEY ("drop_id") REFERENCES "public"."club_drops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_drop_items" ADD CONSTRAINT "club_drop_items_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "club_drop_items_drop_variant_unique" ON "club_drop_items" USING btree ("drop_id","variant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "club_drops_token_unique" ON "club_drops" USING btree ("token");