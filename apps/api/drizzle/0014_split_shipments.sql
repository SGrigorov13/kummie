CREATE TABLE "parcel_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parcel_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "parcel_lines_qty" CHECK ("parcel_lines"."qty" > 0)
);
--> statement-breakpoint
ALTER TABLE "parcel_lines" ADD CONSTRAINT "parcel_lines_parcel_id_parcels_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "public"."parcels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcel_lines" ADD CONSTRAINT "parcel_lines_order_line_id_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "parcel_lines_parcel_line_unique" ON "parcel_lines" USING btree ("parcel_id","order_line_id");--> statement-breakpoint
CREATE INDEX "parcel_lines_order_line_idx" ON "parcel_lines" USING btree ("order_line_id");--> statement-breakpoint
-- Parcels made before split shipments held the whole order.
INSERT INTO "parcel_lines" ("parcel_id", "order_line_id", "qty")
SELECT p."id", l."id", l."qty" - l."refunded_qty"
FROM "parcels" p JOIN "order_lines" l ON l."order_id" = p."order_id"
WHERE p."status" <> 'cancelled' AND l."qty" > l."refunded_qty";
