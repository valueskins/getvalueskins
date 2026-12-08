import type { DealKind, ProductDisposition } from './enums.js';
import { formatInr } from './money.js';

// Homepage (SPEC 18)
export const HOMEPAGE_TAGLINE = 'ValueSkins - Where creators and brands connect to collaborate.';
export const HOMEPAGE_BRAND_PITCH = 'Brands: Post a deal. Select a creator. Pay. Done.';
export const HOMEPAGE_CREATOR_PITCH = 'Creators: Browse deals. Apply. Deliver. Get paid.';
export const CONTINUE_WITH_INSTAGRAM = 'Continue with Instagram';
export const SIGN_IN_WITH_EMAIL = 'Sign in with email';

// Owner page (SPEC 12a)
export const OWNER_LOGIN_CODE_SENT = 'If this email is allowed, a code has been sent.';
export const OWNER_LOGIN_REQUIRED = 'Owner login required';
export const OWNER_LOGIN_CODE_INVALID = 'That code is incorrect or has expired';

// Disabled-button reasons (SPEC 18)
export const APPLICATIONS_CLOSED = 'Applications closed';
export const ADD_UPI_TO_APPLY = 'Add your UPI ID to apply';
export const CANCELLATION_NOT_POSSIBLE_AFTER_FEE =
  'The deal cannot be cancelled after the fee is paid. Write to us if something is wrong.';

export const ALREADY_APPLIED_MESSAGE = 'You have already applied';
export const NO_APPLICATIONS_YET = 'No applications yet';
export const CREATOR_HAS_NO_UPI = 'The creator has not added a UPI ID yet';
export const CREATOR_NOT_AGREED_TO_SHARE_UPI = 'The creator has not agreed to share their UPI ID';
export const WAITING_FOR_CREATOR_TO_CONFIRM =
  'Waiting for the creator to confirm the payment you recorded';
export const NO_PAYMENT_RECORDED_YET = 'The brand has not recorded a payment yet';
export const UPLOAD_LIMIT_REACHED = 'The limit of 20 content links for this deal has been reached';
export const ADD_BILLING_TO_PUBLISH = 'Add billing details to publish';

// Disputes and admin actions (SPEC 12)
export const DISPUTE_NOT_ALLOWED =
  'A dispute can be raised once a creator has been confirmed for the deal';
export const DISPUTE_ALREADY_RESOLVED = 'This dispute is already resolved';
export const DISPUTE_ALREADY_OPEN = 'A dispute is already open on this deal';

// Applicants (SPEC 5.5): why a brand cannot confirm an applicant yet
export const APPLICANT_HAS_NO_UPI = 'This creator has not added a UPI ID';
export const APPLICANT_NO_LONGER_AVAILABLE = 'This creator is no longer available';
export const APPLICATION_ALREADY_DECIDED = 'This application was already decided';
export const DEAL_NO_LONGER_OPEN = 'This deal is no longer open for applications';

// Errors a user can see (SPEC 16): plain, never a raw status name
export const DEAL_JUST_CHANGED = 'This deal just changed. Reload it and try again.';
export const ADMIN_CANCEL_WINDOW =
  'An admin can cancel a deal after the fee is paid and before it is completed.';
export const ADMIN_DEAL_ALREADY_CANCELLED = 'This deal is already cancelled';
export const ADMIN_NO_EMAILS_YET = 'No emails on this deal yet';

// Role and payment errors (SPEC 16): plain words, never a raw role or a provider status
export const ONLY_BRANDS_CAN = 'Only a brand account can do this.';
export const ONLY_CREATORS_CAN = 'Only a creator account can do this.';
export const PAYMENT_NOT_CONFIRMED_YET =
  'Razorpay has not confirmed this payment yet. If money left your account, do not pay again.';
export const PAYMENT_COULD_NOT_BE_CONFIRMED =
  'We could not confirm this payment. If money left your account, do not pay again. We will check it and write to you.';

// Why a deal action cannot be taken now (SPEC 16, WRONG_DEAL_STATUS): no step or status names
export const FEE_NOT_DUE = 'The ValueSkins fee is not due on this deal';
export const NOT_WAITING_FOR_THIS_PAYMENT = 'The deal is no longer waiting for this payment';
export function paymentNotDueYet(stage: 'ADVANCE' | 'FINAL'): string {
  return `The ${stage === 'ADVANCE' ? 'advance' : 'final'} payment is not due yet`;
}
export const CONTENT_CANNOT_BE_SHARED_NOW =
  'Content can be shared once the advance is confirmed, or after the brand asks for changes.';
export const BARTER_LOCATION_CONTENT_CANNOT_BE_SHARED_NOW =
  'Content can be shared once the fee is paid, or after the brand asks for changes.';
export const BARTER_PRODUCTS_CONTENT_CANNOT_BE_SHARED_NOW =
  'Content can be shared once you receive the products, or after the brand asks for changes.';
export const UPLOAD_AFTER_PRODUCTS_RECEIVED =
  'You can share content after you receive the products';
export const BARTER_HAS_NO_ADVANCE = 'This deal has no advance';
export const FEEDBACK_NOT_POSSIBLE_NOW =
  'Changes can be asked for only while the brand is looking at shared content.';
export const APPROVAL_NOT_POSSIBLE_NOW =
  'The content can be approved only while the brand is looking at it.';

// The fee captured after the deal had changed (SPEC 7.3)
export function feeCapturedDealChangedMessage(amountPaise: number): string {
  return `Your payment of ${formatInr(amountPaise)} went through, but the deal had already changed. We will refund it.`;
}
export const FEE_CAPTURED_DEAL_CHANGED_ALERT =
  'Fee received on a deal that had changed, refund by hand';

// Two checks on a captured fee (SPEC 7.3): admin alert subjects, and what the deal's activity says
export const EXTRA_PAYMENT_ON_PAID_ORDER_ALERT =
  'A second payment was captured on a paid fee order, refund by hand';
export const PAYMENT_AMOUNT_MISMATCH_ALERT = 'Payment amount mismatch';
export const EXTRA_PAYMENT_ACTIVITY =
  'A second payment was received for the fee. ValueSkins will refund it.';
export const FEE_AMOUNT_MISMATCH_ACTIVITY =
  'A fee payment did not match the order and was not accepted. ValueSkins has been told.';

// Publishing (SPEC 13)
export const PUBLISH_LIMIT_MESSAGE = 'You can publish up to 10 deals a day';

// Launch gates (SPEC 19): payments and deal posting open later without a deploy
export const PAYMENTS_NOT_OPEN = 'Payments open soon. We will email you when they do.';
export const POSTING_NOT_OPEN = 'Posting deals opens soon. We will email you when it does.';
export const BARTER_NOT_OPEN = 'Barter deals open soon.';
export const FIELD_NOT_FOR_DEAL_KIND = 'This field does not belong to this type of deal';
export const DEAL_KIND_LOCKED =
  'The deal type cannot change once the draft has money or products. Clear them, or start a new draft.';
export const LAUNCH_BANNER_BRAND =
  'Posting deals opens soon. You can set up your profile and billing, and save drafts.';
export const LAUNCH_BANNER_CREATOR =
  'Deals will appear here once brands start posting. Finish your profile and UPI ID so you can apply.';

// Revision limit notice (SPEC 5.5)
export const FIVE_REVISIONS_WARNING =
  'This deal has had 5 revisions. If you cannot agree, raise a dispute.';

// Instagram login (SPEC 6.1, REPLACEMENT_PLAN 2.3)
export const ACCOUNT_TYPE_UNSUPPORTED =
  'ValueSkins needs a public Instagram Business or Creator account. A Business account posts deals as a brand. A Creator account applies to deals.';
export const CONNECT_INSTAGRAM_TO_CONTINUE = 'Connect your Instagram account to continue.';

// Profile details (SPEC 6.4, REPLACEMENT_PLAN 2.4)
export const ADULT_CONFIRMATION_TEXT = 'I am 18 or older.';

// Creator payout details (SPEC 7.2, REPLACEMENT_PLAN 2.1)
export const PAYOUT_CONSENT_TEXT =
  'I agree my UPI ID and name are shown to a brand that confirms me on a deal.';
export const UPI_NOT_VERIFIED_WARNING =
  'We do not verify UPI IDs. Enter yours carefully. A payment to a wrong UPI ID cannot be recalled.';
export const CREATOR_PAYOUT_NOT_SET =
  'This creator has not added a UPI ID, so the deal cannot be confirmed with them';

// Direct payments (REPLACEMENT_PLAN 2.1)
export const PAYMENT_RECORD_DISCLAIMER =
  'Paid directly by the brand to the creator by UPI. ValueSkins did not receive or hold this money.';
export const DIRECT_PAYMENT_ALREADY_RECORDED =
  'A payment is already recorded for this stage and is waiting for the creator to confirm';
export const DIRECT_PAYMENT_NOT_PENDING =
  'This payment was already confirmed or marked as not received';
export const CHECK_YOUR_UPI_APP = 'Check your UPI app and confirm if the money arrived.';

// Payment CTAs (SPEC 5.5) - the amount varies per deal, so these are functions, not fixed strings.
/** The label for the ValueSkins fee. */
export function payFeeLabel(commissionTotalPaise: number): string {
  return `Pay ValueSkins fee: ${formatInr(commissionTotalPaise)}`;
}

export function payAdvanceLabel(advancePaise: number): string {
  return `Pay advance: ${formatInr(advancePaise)}`;
}

export function payFinalLabel(finalPaise: number): string {
  return `Pay final: ${formatInr(finalPaise)}`;
}

/**
 * The deal description template (SPEC 9): placeholder text and an "Insert template" button in the
 * create form. The examples follow the copy rules: money as ₹2,000.00 and dates as 1 to 3 Oct.
 */
export const DEAL_DESCRIPTION_TEMPLATE = [
  'Content type: [3 Instagram posts + 1 reel]',
  'Shooting: [On location required. Studio address: ...]',
  `Travel: [Travel allowance: ${formatInr(2_000_00)} / Not provided]`,
  'Timeline: [Shooting 1 to 3 Oct, posting 5 to 7 Oct, one post per day]',
  'Approval: [1 round of revisions, brand replies within 2 days]',
  'Rights: [Brand may repost for 6 months from posting date]',
  'Deliverables: [1080x1350 JPG, captions in English and Hindi]',
  'Restrictions: [No competitor brands, no explicit content]',
  'Delivery: [Upload to Google Drive and share the link on ValueSkins]',
  '',
  'Additional notes:',
].join('\n');

// Guide for brands (docs/BARTER_PLAN.md sections 2 and 9): a required tick when a deal is published
/** The label of the required tick box above Publish, in the post-a-deal form. */
export const GUIDE_TICK_LABEL = 'I have read the Guide for brands';
export const GUIDE_NOT_TICKED_MESSAGE = `Tick '${GUIDE_TICK_LABEL}' to publish`;

/**
 * Where the support email address goes in the guide. The text never holds an address: the web fills it
 * with `supportEmail` from `GET /api/config` through its `SupportEmail` component, so the one-address
 * rule in SPEC 19 stays as it is.
 */
export const SUPPORT_EMAIL_PLACEHOLDER = '{supportEmail}';

export interface GuideSection {
  /** `A` to `D`; the web shows "A. " before the heading. */
  letter: string;
  heading: string;
  /** One paragraph each, in order. */
  paragraphs: readonly string[];
}

/**
 * The Guide for brands, exact text of docs/BARTER_PLAN.md section 9. It is shown inside the post-a-deal form,
 * above the tick box. The four lettered parts are kept apart so the web can lay them out.
 */
export const GUIDE_FOR_BRANDS: { title: string; sections: readonly GuideSection[] } = {
  title: 'Guide for brands',
  sections: [
    {
      letter: 'A',
      heading: 'The amount you post is final.',
      paragraphs: [
        'The amount you post is the final amount for the deal. It must include everything: media rights if you want them, shipping, travel, any equipment the creator needs at the location, and anything else the deal needs. Work out what everything will cost and budget for it. ValueSkins does not allow the amount to change after the deal is posted, and we do not handle any separate money.',
        'Example: for a ₹10,000.00 deal where you expect the creator to need about ₹2,000.00 for travel, post ₹12,000.00 and write in the description that a travel allowance of ₹2,000.00 is included.',
      ],
    },
    {
      letter: 'B',
      heading: 'Write everything in the description.',
      paragraphs: [
        "When you post a deal, write everything that matters for it in the description, truthfully. For example: the time and the location, and if products are sent to the creator's home, how they are sent and which courier partner you use. This keeps the terms clear for both sides.",
      ],
    },
    {
      letter: 'C',
      heading: "The creator's address.",
      paragraphs: [
        'On a barter deal where products are shipped, the creator gives you their address and phone number after you pay the ValueSkins fee. Use them only to ship the products for this deal, and to book a pickup if the products must be returned. ValueSkins does not keep them: they are deleted when the deal ends.',
      ],
    },
    {
      letter: 'D',
      heading: 'Shipping delays and disputes.',
      paragraphs: [
        `On a barter deal, expect that products can be delayed or lost in transit, and do not expect unreasonable submission deadlines. The creator's content deadline starts only when they mark the products received. A ValueSkins representative is the point of contact for disputes. Either party can raise a dispute from the deal page, or contact us at ${SUPPORT_EMAIL_PLACEHOLDER} or +91 88056 95324.`,
      ],
    },
  ],
};

// Barter deals (docs/BARTER_PLAN.md sections 1, 2 and 4)
export const NORMAL_DEAL_LABEL = 'Normal deal';
export const BARTER_DEAL_LABEL = 'Barter deal';
export const BARTER_LOCATION_LABEL = 'At a location';
export const BARTER_PRODUCTS_LABEL = 'Products shipped';
export const KEEP_PRODUCTS_LABEL = 'Keep the products';
export const RETURN_PRODUCTS_LABEL = 'Return the products';

/** What the post-a-deal form calls each kind of deal. A barter deal is "Barter deal", then one of the two types. */
export const DEAL_KIND_LABELS: Record<DealKind, string> = {
  PAID: NORMAL_DEAL_LABEL,
  BARTER_LOCATION: BARTER_LOCATION_LABEL,
  BARTER_PRODUCTS: BARTER_PRODUCTS_LABEL,
};

export const PRODUCT_DISPOSITION_LABELS: Record<ProductDisposition, string> = {
  KEEP: KEEP_PRODUCTS_LABEL,
  RETURN: RETURN_PRODUCTS_LABEL,
};

/** The creator's consent when they enter a shipping address (docs/BARTER_PLAN.md section 4). */
export const SHIPPING_ADDRESS_CONSENT_TEXT =
  'I agree my address and phone number are shown to the brand on this deal so it can ship the products. ValueSkins deletes them when the deal ends.';

/** The labels of the shipping address form and of the address the brand reads. */
export const SHIPPING_ADDRESS_LABELS = {
  recipientName: 'Recipient name',
  addressLine1: 'Address line 1',
  addressLine2: 'Address line 2',
  city: 'City',
  state: 'State or union territory',
  pinCode: 'PIN code',
  mobile: 'Mobile number',
} as const;

/**
 * The description template for a barter deal at a location (SPEC 9): placeholder text and an
 * "Insert template" button in the create form, in the style of `DEAL_DESCRIPTION_TEMPLATE`.
 */
export const BARTER_LOCATION_DESCRIPTION_TEMPLATE = [
  'Content type: [2 Instagram stories + 1 reel at the place]',
  'Place: [Name and full address of the place]',
  'Date and time: [12 Oct, 4 pm to 6 pm]',
  'What the brand provides: [Food and drinks, the equipment you need, parking]',
  `Money: [${formatInr(1_000_00)} by UPI after approval / No money]`,
  'Timeline: [Posting 14 to 16 Oct]',
  'Approval: [1 round of revisions, brand replies within 2 days]',
  'Rights: [Brand may repost for 6 months from posting date]',
  'Restrictions: [No competitor brands, no explicit content]',
  'Delivery: [Upload to Google Drive and share the link on ValueSkins]',
  '',
  'Additional notes:',
].join('\n');

/**
 * The description template for a barter deal where products are shipped (SPEC 9), in the style of
 * `DEAL_DESCRIPTION_TEMPLATE`.
 */
export const BARTER_PRODUCTS_DESCRIPTION_TEMPLATE = [
  'Content type: [1 reel + 3 Instagram stories]',
  'What is sent: [1 face wash, 1 moisturiser, 1 serum]',
  'How it is packed: [One sealed box in the original packaging]',
  'What to show: [Unbox the parcel, show the label and use each product once]',
  'Courier partner: [Delhivery]',
  'Keep or return: [The creator keeps the products / The creator returns the products after approval]',
  `Money: [${formatInr(500_00)} by UPI after approval / No money]`,
  'Timeline: [Post within 14 days of receiving the products]',
  'Approval: [1 round of revisions, brand replies within 2 days]',
  'Rights: [Brand may repost for 6 months from posting date]',
  'Restrictions: [No competitor brands, no explicit content]',
  'Delivery: [Upload to Google Drive and share the link on ValueSkins]',
  '',
  'Additional notes:',
].join('\n');

// ---- The shipping address on a products deal (docs/BARTER_PLAN.md sections 4 and 8) ----

export const ADDRESS_NOT_NEEDED = 'This deal does not need a shipping address.';
export const ADDRESS_NOT_ALLOWED_NOW =
  'You can add your address only after the brand pays the ValueSkins fee and before the products are shipped.';
export const ADDRESS_LOCKED_BY_SHIPMENT =
  'The brand has recorded a shipment, so the address cannot be changed.';
export const ADDRESS_CANNOT_BE_SAVED = 'Addresses cannot be saved right now. Please try later.';

// Shipments on a products deal (docs/BARTER_PLAN.md section 4).
export const NO_ADDRESS_TO_SHIP_TO = 'The creator has not added a shipping address yet.';
export const SHIPMENT_WAITING_FOR_CREATOR =
  'A shipment is recorded and waits for the creator to confirm it arrived.';
export const NO_SHIPMENT_TO_CONFIRM = 'There is no shipment waiting for you to confirm.';
export const SHIPMENT_NOT_NEEDED = 'This deal does not ship products.';
export const SHIPMENT_NOT_ALLOWED_NOW =
  'Products can be shipped only after the ValueSkins fee is paid and before the creator receives them.';
export const SHIPMENT_ALREADY_DECIDED =
  'This shipment was already confirmed or marked as not received.';
export const SHIPMENT_DEAL_CHANGED = 'The deal is no longer waiting for these products.';

// Returns on a products deal marked "return" (docs/BARTER_PLAN.md section 7).
export const RETURN_NOT_NEEDED = 'This deal does not need the products sent back.';
export const RETURN_NOT_ALLOWED_NOW =
  'Products can be sent back only after the brand approves the content and before the deal ends.';
export const RETURN_WAITING_FOR_BRAND =
  'A return is recorded and waits for the brand to confirm it.';
export const RETURN_ALREADY_CONFIRMED = 'The brand has confirmed the products came back.';
export const NO_RETURN_TO_CONFIRM = 'The creator has not recorded a return yet.';
export const RETURN_ALREADY_DECIDED =
  'This return was already confirmed or marked as not received.';
export const RETURN_DEAL_CHANGED = 'The deal is no longer waiting for this return.';
export const PAYMENT_ALREADY_CONFIRMED = 'The creator already confirmed this payment';
