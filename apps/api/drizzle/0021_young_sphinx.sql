CREATE TABLE "deal_shipments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"deal_id" uuid NOT NULL,
	"courier_name" varchar(60) NOT NULL,
	"tracking_id" varchar(40) NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_at" timestamp with time zone,
	"received_by" uuid,
	"disputed_at" timestamp with time zone,
	"dispute_reason" text,
	CONSTRAINT "deal_shipments_not_received_and_disputed_check" CHECK ("deal_shipments"."received_at" is null or "deal_shipments"."disputed_at" is null),
	CONSTRAINT "deal_shipments_received_by_check" CHECK (("deal_shipments"."received_by" is null) = ("deal_shipments"."received_at" is null)),
	CONSTRAINT "deal_shipments_dispute_reason_check" CHECK (("deal_shipments"."dispute_reason" is null) = ("deal_shipments"."disputed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "deal_shipments" ADD CONSTRAINT "deal_shipments_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_shipments" ADD CONSTRAINT "deal_shipments_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_shipments" ADD CONSTRAINT "deal_shipments_received_by_users_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deal_shipments_deal_id_idx" ON "deal_shipments" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX "deal_shipments_recorded_by_idx" ON "deal_shipments" USING btree ("recorded_by");--> statement-breakpoint
CREATE INDEX "deal_shipments_received_by_idx" ON "deal_shipments" USING btree ("received_by");--> statement-breakpoint
CREATE UNIQUE INDEX "deal_shipments_one_live_per_deal_idx" ON "deal_shipments" USING btree ("deal_id") WHERE "deal_shipments"."received_at" is null and "deal_shipments"."disputed_at" is null;