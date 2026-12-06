// ₹2,000: above the ₹885 fee (ValueSkins fee + GST), decision of 11 November 2026. It applies to paid deals only:
// a paid deal's budget is split into the fee, the advance and the final, all positive, so the budget must
// leave the creator a positive share. A barter deal has no budget minimum, because the fee is paid on top of
// the creator's money and never comes out of it (docs/BARTER_PLAN.md section 1, SPEC 4.2).
export const MIN_BUDGET_PAISE = 2000_00;
export const COMMISSION_FLAT_PAISE = 750_00; // ₹750
export const COMMISSION_PERCENT_BPS = 0; // flat fee only (REPLACEMENT_PLAN 2.2)
export const GST_RATE_BPS = 1800; // 18%
export const ADVANCE_PERCENT = 30;
export const MAX_CONTENT_UPLOADS_PER_DEAL = 20; // SPEC 13

// Barter deal limits (docs/BARTER_PLAN.md section 2, SPEC 9a). Checked at publish and by the barter schemas.
export const MIN_PRODUCT_LINES = 1; // docs/BARTER_PLAN.md section 2: products, 1 to 10 lines
export const MAX_PRODUCT_LINES = 10; // docs/BARTER_PLAN.md section 2
export const PRODUCT_NAME_MIN = 2; // docs/BARTER_PLAN.md section 2: a name of 2 to 100 characters
export const PRODUCT_NAME_MAX = 100; // docs/BARTER_PLAN.md section 2
export const PRODUCT_QUANTITY_MIN = 1; // docs/BARTER_PLAN.md section 2: a quantity of 1 to 100
export const PRODUCT_QUANTITY_MAX = 100; // docs/BARTER_PLAN.md section 2
export const COURIER_NAME_MIN = 2; // docs/BARTER_PLAN.md sections 2 and 4: courier partner and courier name, 2 to 60 characters
export const COURIER_NAME_MAX = 60; // docs/BARTER_PLAN.md sections 2 and 4
export const SHIP_WITHIN_DAYS_MIN = 1; // docs/BARTER_PLAN.md section 2: ship within 1 to 15 days
export const SHIP_WITHIN_DAYS_MAX = 15; // docs/BARTER_PLAN.md section 2
export const CONTENT_DUE_DAYS_MIN = 1; // docs/BARTER_PLAN.md section 2: content due 1 to 30 days after the products are received
export const CONTENT_DUE_DAYS_MAX = 30; // docs/BARTER_PLAN.md section 2
export const MIN_BARTER_MONEY_PAISE = 1_00; // docs/BARTER_PLAN.md section 1: optional money for the creator, from ₹1
export const MIN_PRODUCT_VALUE_PAISE = 1_00; // docs/BARTER_PLAN.md section 2: total retail price of the products, at least ₹1
