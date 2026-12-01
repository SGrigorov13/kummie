CREATE TYPE "public"."comeback_kind" AS ENUM('album', 'single', 'mv', 'preorder');--> statement-breakpoint
CREATE TYPE "public"."comeback_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "comebacks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" text NOT NULL,
	"kind" "comeback_kind" NOT NULL,
	"title" jsonb NOT NULL,
	"date" date NOT NULL,
	"time" text,
	"source_name" text NOT NULL,
	"source_url" text NOT NULL,
	"status" "comeback_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"corrections" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "agency" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "debut_date" date;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "fandom" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "colors" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "lightstick" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "members" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "description" jsonb DEFAULT '{"bg":"","en":""}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "links" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "comebacks" ADD CONSTRAINT "comebacks_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comebacks" ADD CONSTRAINT "comebacks_updated_by_staff_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comebacks_date_idx" ON "comebacks" USING btree ("status","date");--> statement-breakpoint
CREATE INDEX "comebacks_group_idx" ON "comebacks" USING btree ("group_id");