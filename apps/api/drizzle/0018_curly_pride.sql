CREATE TYPE "public"."deal_kind" AS ENUM('PAID', 'BARTER_LOCATION', 'BARTER_PRODUCTS');--> statement-breakpoint
CREATE TYPE "public"."product_disposition" AS ENUM('KEEP', 'RETURN');--> statement-breakpoint
CREATE TABLE "deal_products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"deal_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" varchar(100) NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "deal_products_deal_id_position_unique" UNIQUE("deal_id","position"),
	CONSTRAINT "deal_products_position_check" CHECK ("deal_products"."position" between 0 and 9),
	CONSTRAINT "deal_products_name_check" CHECK (char_length("deal_products"."name") >= 1),
	CONSTRAINT "deal_products_quantity_check" CHECK ("deal_products"."quantity" between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT "deals_published_fields_check";--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "kind" "deal_kind" DEFAULT 'PAID' NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "product_value_paise" bigint;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "product_disposition" "product_disposition";--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "courier_partner" varchar(60);--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "ship_within_days" integer;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "content_due_days" integer;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "guide_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "ship_by_date" date;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "product_received_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deal_products" ADD CONSTRAINT "deal_products_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deals_kind_idx" ON "deals" USING btree ("kind");--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_product_value_check" CHECK ("deals"."product_value_paise" is null or ("deals"."product_value_paise" >= 100 and "deals"."product_value_paise" % 100 = 0));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_courier_partner_check" CHECK ("deals"."courier_partner" is null or char_length("deals"."courier_partner") >= case when "deals"."status" = 'DRAFT' then 1 else 2 end);--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_ship_within_days_check" CHECK ("deals"."ship_within_days" is null or "deals"."ship_within_days" between 1 and 15);--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_content_due_days_check" CHECK ("deals"."content_due_days" is null or "deals"."content_due_days" between 1 and 30);--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_barter_money_check" CHECK ("deals"."kind" = 'PAID' or "deals"."status" = 'DRAFT' or (
        "deals"."advance_paise" = 0 and "deals"."final_paise" = "deals"."creator_amount_paise" and "deals"."creator_amount_paise" >= 0
      ));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_barter_draft_money_check" CHECK ("deals"."kind" = 'PAID' or "deals"."status" <> 'DRAFT' or "deals"."creator_amount_paise" is null or "deals"."creator_amount_paise" >= 100);--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_published_fields_check" CHECK ("deals"."status" = 'DRAFT' or (
        "deals"."title" is not null and "deals"."description" is not null
        and "deals"."application_deadline" is not null and "deals"."budget_paise" is not null
        and "deals"."commission_base_paise" is not null and "deals"."commission_gst_paise" is not null
        and "deals"."commission_total_paise" is not null and "deals"."creator_amount_paise" is not null
        and "deals"."advance_paise" is not null and "deals"."final_paise" is not null
        and (
          ("deals"."kind" in ('PAID', 'BARTER_LOCATION')
            and "deals"."content_upload_deadline" is not null and "deals"."deal_deadline" is not null)
          or ("deals"."kind" = 'BARTER_PRODUCTS'
            and "deals"."product_value_paise" is not null and "deals"."product_disposition" is not null
            and "deals"."courier_partner" is not null and "deals"."ship_within_days" is not null
            and "deals"."content_due_days" is not null)
        )
      ));--> statement-breakpoint
-- Every deal published from now on has the brand's tick of the Guide for brands (docs/BARTER_PLAN.md
-- section 2). A CHECK would reject the deals published before the tick existed, so the rule is on the
-- publishing step itself.
CREATE FUNCTION "deals_require_guide_tick"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'a deal cannot be published without guide_accepted_at'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'deals_guide_tick_check';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "deals_guide_tick" BEFORE UPDATE OF "status" ON "deals"
  FOR EACH ROW
  WHEN (OLD."status" = 'DRAFT' AND NEW."status" = 'OPEN' AND NEW."guide_accepted_at" IS NULL)
  EXECUTE FUNCTION "deals_require_guide_tick"();
