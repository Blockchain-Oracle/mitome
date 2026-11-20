CREATE TYPE "public"."list_kind" AS ENUM('email', 'account', 'wallet');--> statement-breakpoint
CREATE TABLE "owner_list" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"kind" "list_kind" NOT NULL,
	"name" text NOT NULL,
	"salt" "bytea" NOT NULL,
	"entries" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "owner_list_entry" (
	"list_id" text NOT NULL,
	"hash" "bytea" NOT NULL,
	CONSTRAINT "owner_list_entry_list_id_hash_pk" PRIMARY KEY("list_id","hash")
);
--> statement-breakpoint
CREATE TABLE "verification_session" (
	"id" text PRIMARY KEY NOT NULL,
	"form_id" text NOT NULL,
	"subject" text NOT NULL,
	"passed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"seeds" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pending" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "owner_list" ADD CONSTRAINT "owner_list_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_list" ADD CONSTRAINT "owner_list_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_list_entry" ADD CONSTRAINT "owner_list_entry_list_id_owner_list_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."owner_list"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_session" ADD CONSTRAINT "verification_session_form_id_form_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."form"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "verification_session_expires_at_index" ON "verification_session" USING btree ("expires_at");