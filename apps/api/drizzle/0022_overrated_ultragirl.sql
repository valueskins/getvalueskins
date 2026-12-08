CREATE TABLE "deal_returns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"deal_id" uuid NOT NULL,
	"courier_name" varchar(60) NOT NULL,
	"tracking_id" varchar(40) NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"returned_at" timestamp with time zone,
	"confirmed_by" uuid,
	"disputed_at" timestamp with time zone,
	"dispute_reason" text,
	CONSTRAINT "deal_returns_not_returned_and_disputed_check" CHECK ("deal_returns"."returned_at" is null or "deal_returns"."disputed_at" is null),
	CONSTRAINT "deal_returns_confirmed_by_check" CHECK (("deal_returns"."confirmed_by" is null) = ("deal_returns"."returned_at" is null)),
	CONSTRAINT "deal_returns_dispute_reason_check" CHECK (("deal_returns"."dispute_reason" is null) = ("deal_returns"."disputed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "deal_returns" ADD CONSTRAINT "deal_returns_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_returns" ADD CONSTRAINT "deal_returns_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_returns" ADD CONSTRAINT "deal_returns_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deal_returns_deal_id_idx" ON "deal_returns" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX "deal_returns_recorded_by_idx" ON "deal_returns" USING btree ("recorded_by");--> statement-breakpoint
CREATE INDEX "deal_returns_confirmed_by_idx" ON "deal_returns" USING btree ("confirmed_by");--> statement-breakpoint
CREATE UNIQUE INDEX "deal_returns_one_live_per_deal_idx" ON "deal_returns" USING btree ("deal_id") WHERE "deal_returns"."returned_at" is null and "deal_returns"."disputed_at" is null;