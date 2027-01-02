CREATE TYPE "public"."concert_source" AS ENUM('agency', 'group', 'seller');--> statement-breakpoint
CREATE TYPE "public"."concert_status" AS ENUM('announced', 'on_sale', 'sold_out', 'postponed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."tour_status" AS ENUM('draft', 'review', 'published');--> statement-breakpoint
CREATE TABLE "tour_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tour_id" uuid NOT NULL,
	"date" date NOT NULL,
	"time" text,
	"country" text NOT NULL,
	"city" jsonb NOT NULL,
	"venue" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"status" "concert_status" NOT NULL,
	"tickets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sales" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_kind" "concert_source" NOT NULL,
	"source_url" text NOT NULL,
	"checked_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tours" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"group_id" text NOT NULL,
	"name" jsonb NOT NULL,
	"description" jsonb,
	"prices" jsonb,
	"source_kind" "concert_source" NOT NULL,
	"source_url" text NOT NULL,
	"checked_on" date,
	"status" "tour_status" DEFAULT 'draft' NOT NULL,
	"review" jsonb,
	"published_at" timestamp with time zone,
	"corrections" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tours_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "tour_dates" ADD CONSTRAINT "tour_dates_tour_id_tours_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tours" ADD CONSTRAINT "tours_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tours" ADD CONSTRAINT "tours_updated_by_staff_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tour_dates_date_idx" ON "tour_dates" USING btree ("date");--> statement-breakpoint
CREATE INDEX "tour_dates_tour_idx" ON "tour_dates" USING btree ("tour_id");--> statement-breakpoint
CREATE INDEX "tours_group_idx" ON "tours" USING btree ("group_id");