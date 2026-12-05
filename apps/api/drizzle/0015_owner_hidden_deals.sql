CREATE TABLE "owner_hidden_deals" (
	"deal_id" uuid PRIMARY KEY NOT NULL,
	"hidden_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "owner_hidden_deals" ADD CONSTRAINT "owner_hidden_deals_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "owner_hidden_deals_hidden_at_idx" ON "owner_hidden_deals" USING btree ("hidden_at" DESC NULLS LAST,"deal_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "deals_commission_paid_at_idx" ON "deals" USING btree ("commission_paid_at") WHERE "deals"."commission_paid_at" is not null;