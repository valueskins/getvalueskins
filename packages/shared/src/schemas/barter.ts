import { z } from 'zod';
import {
  COURIER_NAME_MAX,
  COURIER_NAME_MIN,
  CONTENT_DUE_DAYS_MAX,
  MAX_PRODUCT_LINES,
  PRODUCT_NAME_MAX,
  PRODUCT_QUANTITY_MAX,
  SHIP_WITHIN_DAYS_MAX,
} from '../config.js';
import { DEAL_KINDS, PRODUCT_DISPOSITIONS, RETURN_STATUSES, SHIPMENT_STATUSES } from '../enums.js';
import {
  INDIAN_STATES_AND_UNION_TERRITORIES,
  PIN_CODE_REGEX,
  normalizeMobile,
} from '../shippingAddress.js';
import { UPI_NAME_MAX, UPI_NAME_MIN, UPI_NAME_REGEX } from '../payoutUpi.js';
import { MAX_BUDGET_RUPEES } from './common.js';

/**
 * The barter fields of a deal draft (docs/BARTER_PLAN.md section 2). Like the paid draft fields, every one
 * is optional and `null` clears it: a draft is filled in step by step, the upper bounds stay (nothing
 * unbounded is stored) and the lower bounds are as loose as a paid draft's. The full rules are in
 * `validateDealForPublish`. `dealCreateSchema` and `dealUpdateSchema` include these fields.
 */
export const dealProductLineDraftSchema = z
  .object({
    name: z.string().trim().min(1).max(PRODUCT_NAME_MAX),
    quantity: z.number().int().positive().max(PRODUCT_QUANTITY_MAX),
  })
  .strict();

export const dealBarterDraftFieldsSchema = z
  .object({
    kind: z.enum(DEAL_KINDS).optional(),
    /** The optional money for the creator, in whole rupees. `null` means no money. */
    moneyRupees: z.number().int().positive().max(MAX_BUDGET_RUPEES).nullable().optional(),
    products: z.array(dealProductLineDraftSchema).max(MAX_PRODUCT_LINES).nullable().optional(),
    /** The total retail price of the products, in whole rupees. Information only, never money. */
    productValueRupees: z.number().int().positive().max(MAX_BUDGET_RUPEES).nullable().optional(),
    productDisposition: z.enum(PRODUCT_DISPOSITIONS).nullable().optional(),
    courierPartner: z.string().trim().min(1).max(COURIER_NAME_MAX).nullable().optional(),
    shipWithinDays: z.number().int().positive().max(SHIP_WITHIN_DAYS_MAX).nullable().optional(),
    contentDueDays: z.number().int().positive().max(CONTENT_DUE_DAYS_MAX).nullable().optional(),
  })
  .strict();

export type DealBarterDraftFields = z.infer<typeof dealBarterDraftFieldsSchema>;

// ---- The shipping address a creator gives on a products deal (docs/BARTER_PLAN.md section 4) ----

export const ADDRESS_LINE_1_MIN = 5;
export const ADDRESS_LINE_MAX = 120;
export const CITY_MIN = 2;
export const CITY_MAX = 60;

// These messages name the problem and never repeat what was typed.
export const INVALID_RECIPIENT_NAME =
  'Enter the recipient name using letters, spaces, dots, hyphens and apostrophes, 2 to 80 characters.';
export const INVALID_ADDRESS_LINE_1 = 'Enter address line 1, 5 to 120 characters.';
export const INVALID_ADDRESS_LINE_2 = 'Address line 2 can be up to 120 characters.';
export const INVALID_CITY = 'Enter the city, 2 to 60 characters.';
export const INVALID_STATE = 'Choose a state or union territory from the list.';
export const INVALID_PIN_CODE = 'Enter a 6 digit PIN code that does not start with 0.';
export const INVALID_MOBILE_NUMBER =
  'Enter a 10 digit mobile number starting with 6, 7, 8 or 9. +91 or 0 at the start is fine.';
export const ADDRESS_CONSENT_REQUIRED = 'Tick the box to agree before you save the address.';

/**
 * POST the creator's shipping address (docs/BARTER_PLAN.md sections 4 and 8). Values are trimmed, the
 * mobile number comes out as 10 digits, and an empty address line 2 comes out absent.
 */
export const shippingAddressInputSchema = z
  .object({
    recipientName: z
      .string()
      .trim()
      .refine(
        (value) =>
          value.length >= UPI_NAME_MIN &&
          value.length <= UPI_NAME_MAX &&
          UPI_NAME_REGEX.test(value),
        { message: INVALID_RECIPIENT_NAME },
      ),
    addressLine1: z
      .string()
      .trim()
      .min(ADDRESS_LINE_1_MIN, INVALID_ADDRESS_LINE_1)
      .max(ADDRESS_LINE_MAX, INVALID_ADDRESS_LINE_1),
    addressLine2: z
      .string()
      .trim()
      .max(ADDRESS_LINE_MAX, INVALID_ADDRESS_LINE_2)
      .optional()
      .transform((value) => (value === undefined || value === '' ? undefined : value)),
    city: z.string().trim().min(CITY_MIN, INVALID_CITY).max(CITY_MAX, INVALID_CITY),
    state: z.enum(INDIAN_STATES_AND_UNION_TERRITORIES, { error: INVALID_STATE }),
    pinCode: z.string().trim().regex(PIN_CODE_REGEX, INVALID_PIN_CODE),
    mobile: z
      .string()
      .trim()
      .transform((value, ctx) => {
        const normalized = normalizeMobile(value);
        if (normalized === null) {
          ctx.addIssue({ code: 'custom', message: INVALID_MOBILE_NUMBER });
          return z.NEVER;
        }
        return normalized;
      }),
    consent: z.literal(true, { error: ADDRESS_CONSENT_REQUIRED }),
  })
  .strict();

export type ShippingAddressInput = z.infer<typeof shippingAddressInputSchema>;

// ---- Shipments (docs/BARTER_PLAN.md section 4) ----

/** The tracking ID: 4 to 40 characters from A-Z a-z 0-9 - /. */
export const TRACKING_ID_REGEX = /^[A-Za-z0-9\-/]{4,40}$/;
export const SHIPMENT_REASON_MAX = 500;

export const INVALID_COURIER_NAME = 'Enter the courier name, 2 to 60 characters.';
export const INVALID_TRACKING_ID =
  'Enter the tracking ID: 4 to 40 letters, digits, hyphens or slashes.';
export const REASON_REQUIRED = 'Say what went wrong, up to 500 characters.';

/** The brand marks the products shipped. Both fields are required. */
export const shipmentRecordSchema = z
  .object({
    courierName: z
      .string()
      .trim()
      .min(COURIER_NAME_MIN, INVALID_COURIER_NAME)
      .max(COURIER_NAME_MAX, INVALID_COURIER_NAME),
    trackingId: z.string().trim().regex(TRACKING_ID_REGEX, INVALID_TRACKING_ID),
  })
  .strict();

export type ShipmentRecordInput = z.infer<typeof shipmentRecordSchema>;

/** The creator says the products did not arrive, or arrived damaged or wrong. */
export const shipmentNotReceivedSchema = z
  .object({
    reason: z.string().trim().min(1, REASON_REQUIRED).max(SHIPMENT_REASON_MAX, REASON_REQUIRED),
  })
  .strict();

export type ShipmentNotReceivedInput = z.infer<typeof shipmentNotReceivedSchema>;

/** POST /shipments/:id/received takes no body. */
export const shipmentReceivedSchema = z.object({}).strict();

/** A shipment as the brand, the confirmed creator and admins see it. It never holds the address. */
export const shipmentViewSchema = z.object({
  id: z.string(),
  courierName: z.string(),
  trackingId: z.string(),
  recordedAt: z.string(),
  receivedAt: z.string().nullable(),
  disputedAt: z.string().nullable(),
  disputeReason: z.string().nullable(),
  status: z.enum(SHIPMENT_STATUSES),
});

export type ShipmentView = z.infer<typeof shipmentViewSchema>;

export const shipmentResponseSchema = z.object({ shipment: shipmentViewSchema });

// ---- Returns (docs/BARTER_PLAN.md section 7). The creator records one with `shipmentRecordSchema`. ----

/** POST /returns/:id/confirm takes no body. */
export const returnConfirmSchema = z.object({}).strict();

/** The brand says the products did not come back, or came back damaged or wrong. */
export const returnNotReceivedSchema = shipmentNotReceivedSchema;

/** A return as the brand, the confirmed creator and admins see it. */
export const returnViewSchema = z.object({
  id: z.string(),
  courierName: z.string(),
  trackingId: z.string(),
  recordedAt: z.string(),
  returnedAt: z.string().nullable(),
  disputedAt: z.string().nullable(),
  disputeReason: z.string().nullable(),
  status: z.enum(RETURN_STATUSES),
});

export type ReturnView = z.infer<typeof returnViewSchema>;

export const returnResponseSchema = z.object({ productReturn: returnViewSchema });

// ---- Reading the shipping address ----

/** What everyone but the deal's brand sees: initials, city and state (see maskShippingAddress). */
export const maskedShippingAddressSchema = z.object({
  recipientInitials: z.string(),
  city: z.string(),
  state: z.string(),
});

/** On a products deal's detail: whether the creator has given an address, and its masked form. */
export const dealShippingAddressSchema = z.object({
  entered: z.boolean(),
  masked: maskedShippingAddressSchema.nullable(),
});

/**
 * GET and PUT /deals/:id/shipping-address. `address` is set only for the deal's brand, while the deal is
 * neither completed nor cancelled.
 */
export const shippingAddressResponseSchema = dealShippingAddressSchema.extend({
  address: z
    .object({
      recipientName: z.string(),
      addressLine1: z.string(),
      addressLine2: z.string().nullable(),
      city: z.string(),
      state: z.string(),
      pinCode: z.string(),
      mobile: z.string(),
    })
    .nullable(),
});

export type DealShippingAddress = z.infer<typeof dealShippingAddressSchema>;
export type ShippingAddressResponse = z.infer<typeof shippingAddressResponseSchema>;
