CREATE TABLE "check_in" (
	"form_id" text NOT NULL,
	"nullifier" text NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"by_user" text,
	"by_door_link" text,
	CONSTRAINT "check_in_form_id_nullifier_pk" PRIMARY KEY("form_id","nullifier")
);
--> statement-breakpoint
CREATE TABLE "door_link" (
	"id" text PRIMARY KEY NOT NULL,
	"form_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"label" text NOT NULL,
	"created_by" text,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "check_in" ADD CONSTRAINT "check_in_form_id_form_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."form"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_in" ADD CONSTRAINT "check_in_by_user_user_id_fk" FOREIGN KEY ("by_user") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_in" ADD CONSTRAINT "check_in_by_door_link_door_link_id_fk" FOREIGN KEY ("by_door_link") REFERENCES "public"."door_link"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "door_link" ADD CONSTRAINT "door_link_form_id_form_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."form"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "door_link" ADD CONSTRAINT "door_link_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "check_in_form_id_checked_in_at_index" ON "check_in" USING btree ("form_id","checked_in_at");--> statement-breakpoint
CREATE UNIQUE INDEX "door_link_token" ON "door_link" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "door_link_form_id_index" ON "door_link" USING btree ("form_id");