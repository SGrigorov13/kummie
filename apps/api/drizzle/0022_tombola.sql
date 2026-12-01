CREATE TABLE "tombola_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" bigint GENERATED ALWAYS AS IDENTITY (sequence name "tombola_entries_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1),
	"tombola_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"rules_version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip" text,
	"withdrawn_at" timestamp with time zone,
	"draw_rank" integer
);
--> statement-breakpoint
CREATE TABLE "tombola_parent_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"parent_email" text NOT NULL,
	"token_hash" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	"parent_name" text,
	"ip" text,
	"rules_version" text,
	"withdrawn_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tombola_winners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tombola_id" uuid NOT NULL,
	"prize_index" integer NOT NULL,
	"entry_id" uuid NOT NULL,
	"minor" boolean NOT NULL,
	"forfeited_at" timestamp with time zone,
	"prize_token_hash" text,
	"prize_confirmed_at" timestamp with time zone,
	"prize_confirm_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tombolas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"prizes" jsonb NOT NULL,
	"opens_at" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"draw_at" timestamp with time zone NOT NULL,
	"rules" jsonb NOT NULL,
	"rules_version" text NOT NULL,
	"drawn_at" timestamp with time zone,
	"draw_seed" text,
	"valid_entries" integer,
	"drawn_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tombolas_dates" CHECK ("tombolas"."closes_at" > "tombolas"."opens_at" and "tombolas"."draw_at" >= "tombolas"."closes_at")
);
--> statement-breakpoint
ALTER TABLE "tombola_entries" ADD CONSTRAINT "tombola_entries_tombola_id_tombolas_id_fk" FOREIGN KEY ("tombola_id") REFERENCES "public"."tombolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tombola_entries" ADD CONSTRAINT "tombola_entries_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tombola_parent_consents" ADD CONSTRAINT "tombola_parent_consents_entry_id_tombola_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."tombola_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tombola_winners" ADD CONSTRAINT "tombola_winners_tombola_id_tombolas_id_fk" FOREIGN KEY ("tombola_id") REFERENCES "public"."tombolas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tombola_winners" ADD CONSTRAINT "tombola_winners_entry_id_tombola_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."tombola_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tombolas" ADD CONSTRAINT "tombolas_drawn_by_staff_users_id_fk" FOREIGN KEY ("drawn_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tombola_entries_member_unique" ON "tombola_entries" USING btree ("tombola_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tombola_entries_number_unique" ON "tombola_entries" USING btree ("number");--> statement-breakpoint
CREATE INDEX "tombola_entries_customer_idx" ON "tombola_entries" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tombola_parent_consents_token_unique" ON "tombola_parent_consents" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "tombola_parent_consents_entry_idx" ON "tombola_parent_consents" USING btree ("entry_id","requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tombola_winners_prize_unique" ON "tombola_winners" USING btree ("tombola_id","prize_index") WHERE "tombola_winners"."forfeited_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "tombola_winners_entry_unique" ON "tombola_winners" USING btree ("entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tombola_winners_token_unique" ON "tombola_winners" USING btree ("prize_token_hash");--> statement-breakpoint
CREATE INDEX "tombolas_opens_idx" ON "tombolas" USING btree ("opens_at");