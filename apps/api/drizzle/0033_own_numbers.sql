ALTER TABLE "parcels" ADD COLUMN "number" bigint;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_seq_unique" ON "orders" USING btree ("seq");--> statement-breakpoint
CREATE UNIQUE INDEX "parcels_number_unique" ON "parcels" USING btree ("number");