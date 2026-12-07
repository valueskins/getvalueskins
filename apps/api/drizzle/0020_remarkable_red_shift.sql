CREATE TABLE "deal_shipping_addresses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"deal_id" uuid NOT NULL,
	"recipient_name_encrypted" text,
	"address_line1_encrypted" text,
	"address_line2_encrypted" text,
	"pin_code_encrypted" text,
	"mobile_encrypted" text,
	"city" varchar(60) NOT NULL,
	"state" varchar(60) NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"replaced_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "deal_shipping_addresses_deal_id_unique" UNIQUE("deal_id"),
	CONSTRAINT "deal_shipping_addresses_deleted_check" CHECK ("deal_shipping_addresses"."deleted_at" is null or (
        "deal_shipping_addresses"."recipient_name_encrypted" is null and "deal_shipping_addresses"."address_line1_encrypted" is null
        and "deal_shipping_addresses"."address_line2_encrypted" is null and "deal_shipping_addresses"."pin_code_encrypted" is null
        and "deal_shipping_addresses"."mobile_encrypted" is null
      )),
	CONSTRAINT "deal_shipping_addresses_kept_check" CHECK ("deal_shipping_addresses"."deleted_at" is not null or (
        "deal_shipping_addresses"."recipient_name_encrypted" is not null and "deal_shipping_addresses"."address_line1_encrypted" is not null
        and "deal_shipping_addresses"."pin_code_encrypted" is not null and "deal_shipping_addresses"."mobile_encrypted" is not null
      ))
);
--> statement-breakpoint
ALTER TABLE "deal_shipping_addresses" ADD CONSTRAINT "deal_shipping_addresses_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE cascade ON UPDATE no action;