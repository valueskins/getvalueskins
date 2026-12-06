# Barter deals - plan

Decided by the founders on 7 December 2026. Built in ten prompts. docs/SPEC.md stays the source of truth for what runs, and each prompt updates it for what it builds.

## 1. What a barter deal is

- When a brand clicks "Post a deal", it first chooses a normal deal (the paid deal that exists today) or a barter deal.
- A barter deal is exactly one of two types, never both:
  - **At a location** (`BARTER_LOCATION`): the creator comes to a place the brand names. The creator's address is never asked for.
  - **Products shipped** (`BARTER_PRODUCTS`): the brand sends products to the creator.
- Deal kinds are `PAID`, `BARTER_LOCATION` and `BARTER_PRODUCTS`. Every existing deal is `PAID`.
- The brand pays the ValueSkins fee, the same flat ₹750 + 18% GST (₹885.00) as on paid deals, through the same Razorpay flow, with the same tax invoice.
- **Optional money for the creator.** The brand may add money, any whole-rupee amount from ₹1. The fee is paid on top, so the creator gets the full amount. The money is one direct UPI payment after the brand approves the content, with the same record, confirm and not-received steps as today's final payment (it uses the `FINAL` direct-payment stage). A barter deal has no advance.
- Money breakdown of a barter deal, frozen at publish like every deal: fee base, GST and fee total as for paid deals; creator amount = the money (0 when none); advance = 0; final = the money; budget = fee total + money (everything the brand pays).
- **This changes the money invariant on purpose.** Today CLAUDE.md section 6.3 and docs/SPEC.md section 4.2 say: fee total + advance + final = budget, all positive, with the advance at 30% of the creator's share, and the minimum budget (section 4.2) keeps the creator's share positive. From Prompt 2:
  - **Paid deals:** nothing changes. All three amounts are positive, the advance is 30% of the creator's share, and the minimum budget applies.
  - **Barter deals:** fee total + advance + final = budget still holds. The fee total is positive. The advance is always 0. The final equals the creator amount and is 0 or more (0 when the deal has no money). The minimum budget does not apply, because the fee is paid on top of the money and never comes out of the creator's share.
  - Prompt 2 updates CLAUDE.md section 6.3, docs/SPEC.md section 4.2 and the comment on MIN_BUDGET_PAISE to say this, in the same change as the code.
- No chat and no negotiation, as on paid deals. Everything happens through the deal page, the deal description and the existing dispute form.
- A published barter deal cannot be edited, like every deal.

## 2. Posting

**Every deal, paid and barter.** The Guide for brands (section 9) is shown inside the post-a-deal form, above a required tick box: "I have read the Guide for brands". Publishing is refused without the tick. The time of the tick is stored on the deal.

**At a location.** Title, description, optional money, and the three dates as on paid deals (application deadline, content upload deadline, deal ends).

**Products shipped.**
- Title, description, optional money.
- Products: 1 to 10 lines, each a name (2 to 100 characters) and a quantity (1 to 100). [check: limits]
- Total retail price of the products (the printed maximum retail price), whole rupees, at least ₹1. Shown to creators. It is information only and is never money in the breakdown.
- Keep or return: whether the creator keeps the products or returns them.
- Courier partner: free text, 2 to 60 characters.
- Ship within: 1 to 15 days (section 4).
- Content due: 1 to 30 days after the creator marks the products received.
- Application deadline only. No fixed content upload deadline and no "Deal ends" date. The content upload deadline is set when the products are received (section 4).

## 3. Applying and confirming

As today. A creator needs a saved UPI ID (with name and consent) to apply, and to be confirmed, only when the deal has money for the creator: every paid deal, and barter deals with money. [check]

## 4. Products shipped: after the fee

1. **Address.** When the fee is paid (COMMISSION_PAID), the confirmed creator is asked for a shipping address: recipient name, address line 1, address line 2 (optional), city, state (from the list of Indian states and union territories), PIN code (6 digits, not starting with 0), and a mobile number (required, 10 digits starting with 6 to 9; a leading +91 is accepted and removed). Consent, required: "I agree my address and phone number are shown to the brand on this deal so it can ship the products. ValueSkins deletes them when the deal ends."
2. **Reminder.** If the address is not entered 24 hours after the fee, the creator gets one reminder email a day until it is. [check]
3. **Ship by.** The ship-within days count from the day (India Standard Time) the creator enters the address, because the brand cannot ship before it has the address. The ship-by date is stored then. [check: you chose "N days after the fee"; this counts from the address instead]
4. **Shipping.** The brand sees the full address and phone and marks the products shipped with the courier name and the tracking ID, both required. Recording a shipment never moves the deal. Only one live shipment per deal at a time.
5. **Received.** The creator clicks "I received the products". The deal moves to the new status `PRODUCT_RECEIVED`, `product_received_at` is stamped, and the content upload deadline is set to the received date (India Standard Time) plus the content-due days.
6. **Not received or a problem.** The creator can instead say the products did not arrive, or arrived damaged or wrong, with a reason. The shipment is marked disputed and kept, the deal does not move, both parties get an email, and the admin gets alert A1. The brand can then record a new shipment with a new tracking ID. This is the same shape as a direct payment marked not received.
7. **Shipping overdue** (derived, never stored): a products deal in COMMISSION_PAID, with an address, no live or received shipment, and past the end of its ship-by date. The deal shows "Shipping overdue", the brand gets one reminder email a day, and the creator can raise a dispute. Only an admin can cancel, as today.
8. Content upload, revisions and review are as today.

## 5. At a location: after the fee

There is no advance. After the fee (COMMISSION_PAID), the creator goes straight to uploading content. The fixed content upload deadline applies as today. Content overdue for these deals is COMMISSION_PAID or REVISION_REQUESTED past that deadline.

## 6. Approval and completion (both barter types)

- **No money and no return:** the brand's final approval completes the deal at once (CONTENT_UPLOADED to COMPLETED, with `approved_at` and `completed_at` both stamped).
- **Otherwise:** final approval moves the deal to APPROVED. The deal completes when everything still owed is done, in any order:
  - money: the creator confirms the direct UPI payment arrived (FINAL stage)
  - return: the brand confirms the products came back (section 7)
- Whoever finishes the last outstanding item moves the deal to COMPLETED, in the same transaction.

## 7. Returns (products deals marked "return")

1. After the brand's final approval, the brand books a courier pickup from the creator's address and pays for it.
2. The creator hands the products over and enters the pickup tracking ID (and the courier name).
3. The brand confirms "Products returned", or "Not received back" with a reason. Not received back marks the return record disputed and kept, emails both parties and sends the admin alert A1; the creator can enter a new tracking ID. [check]
4. Return records follow the same rules as shipments: one live record at a time, never edited once decided.

## 8. Address privacy

- Stored only on products deals, in its own table, never on the user. Street lines, PIN code, recipient name and phone are encrypted at rest with AES-256-GCM using a new key, `SHIPPING_ADDRESS_ENCRYPTION_KEY`. City and state are stored in plain text. [check: new environment variable]
- **Full address and phone:** only the deal's brand, from when the creator enters it until the deal completes or is cancelled. Every other view masks it: the creator's own view, admins and the owner page see recipient name initials, city and state only. [check: admins masked, like UPI IDs today] The creator can replace the address until the first shipment is recorded. [check]
- Never logged, never in an email body, a deal event, a socket payload or the deal record.
- **Deletion** (street lines, PIN code, recipient name and phone are deleted; city and state stay):
  - when the deal completes
  - when an admin cancels the deal and no dispute is open on it
  - when an admin cancels the deal while a dispute is open: when the last open dispute on that deal is resolved
  - when the creator's account is deleted
  - a daily job deletes any address these rules should already have deleted
- The deal record PDF (ADP) shows the creator's city and state only.

## 9. Guide for brands (exact text, stored in packages/shared/src/copy.ts)

Guide for brands

A. The amount you post is final.
The amount you post is the final amount for the deal. It must include everything: media rights if you want them, shipping, travel, any equipment the creator needs at the location, and anything else the deal needs. Work out what everything will cost and budget for it. ValueSkins does not allow the amount to change after the deal is posted, and we do not handle any separate money.
Example: for a ₹10,000.00 deal where you expect the creator to need about ₹2,000.00 for travel, post ₹12,000.00 and write in the description that a travel allowance of ₹2,000.00 is included.

B. Write everything in the description.
When you post a deal, write everything that matters for it in the description, truthfully. For example: the time and the location, and if products are sent to the creator's home, how they are sent and which courier partner you use. This keeps the terms clear for both sides.

C. The creator's address.
On a barter deal where products are shipped, the creator gives you their address and phone number after you pay the ValueSkins fee. Use them only to ship the products for this deal, and to book a pickup if the products must be returned. ValueSkins does not keep them: they are deleted when the deal ends.

D. Shipping delays and disputes.
On a barter deal, expect that products can be delayed or lost in transit, and do not expect unreasonable submission deadlines. The creator's content deadline starts only when they mark the products received. A ValueSkins representative is the point of contact for disputes. Either party can raise a dispute from the deal page, or contact us at {supportEmail} or +91 88056 95324.

In this text, {supportEmail} is a placeholder, not a fixed address. The web fills it with the support address from GET /api/config (SUPPORT_EMAIL, founder@valueskins.com today), through the existing SupportEmail component, so the one-address rule in docs/SPEC.md stays as it is. The phone number is the one already on the terms, refunds and how-it-works pages.

## 10. Launch switch

`BARTER_DEALS_MODE` is `off`, `admins` or `on`, read at startup like `DEAL_POSTING_MODE`. Unset or blank, it is `off` in production and `on` everywhere else. While it is closed for a viewer, the barter choice is hidden and the API refuses to create, publish or apply to barter deals (`403 BARTER_NOT_OPEN`, "Barter deals open soon."). Deals already past OPEN carry on. The guide tick applies to every deal whatever this switch says.

## 11. Statuses and transitions

New status: `PRODUCT_RECEIVED` (products deals only). Every transition row lists the deal kinds it applies to.

All kinds: DRAFT to OPEN (brand), OPEN to CONFIRMED (brand), OPEN to CANCELLED (brand), CONFIRMED to COMMISSION_PAID (system), CONFIRMED to CANCELLED (brand), CONTENT_UPLOADED to REVISION_REQUESTED (brand), REVISION_REQUESTED to CONTENT_UPLOADED (creator), and admin cancel from every status after the fee and before COMPLETED.

PAID only (unchanged): COMMISSION_PAID to ADVANCE_PAID (creator), ADVANCE_PAID to CONTENT_UPLOADED (creator), CONTENT_UPLOADED to APPROVED (brand), APPROVED to COMPLETED (creator).

BARTER_LOCATION: COMMISSION_PAID to CONTENT_UPLOADED (creator), CONTENT_UPLOADED to COMPLETED (brand, only with no money), CONTENT_UPLOADED to APPROVED (brand, only with money), APPROVED to COMPLETED (creator, when the money is confirmed).

BARTER_PRODUCTS: COMMISSION_PAID to PRODUCT_RECEIVED (creator), PRODUCT_RECEIVED to CONTENT_UPLOADED (creator), CONTENT_UPLOADED to COMPLETED (brand, only with no money and "keep"), CONTENT_UPLOADED to APPROVED (brand, with money or "return"), APPROVED to COMPLETED (creator or brand, whoever finishes the last outstanding item), and admin cancel from PRODUCT_RECEIVED too.

## 12. Not in this plan

Chat. A deal that is both at a location and shipped. Creator feed filters for barter. Changing any amount after publishing. A separate public page for the guide.
