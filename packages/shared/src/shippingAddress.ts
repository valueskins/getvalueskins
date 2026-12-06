/**
 * The shipping address a creator gives on a products deal (docs/BARTER_PLAN.md sections 4 and 8). This
 * file holds the shared rules and the mask. The address itself is stored only on the deal's own table,
 * encrypted, and shown in full only to the deal's brand.
 */

/** The 28 states, then the 8 union territories, as the creator picks them. */
export const INDIAN_STATES_AND_UNION_TERRITORIES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;
export type IndianState = (typeof INDIAN_STATES_AND_UNION_TERRITORIES)[number];

/** Six digits, not starting with 0. */
export const PIN_CODE_REGEX = /^[1-9][0-9]{5}$/;

/** Ten digits starting with 6 to 9, once a leading +91 or 0 is removed. */
export const MOBILE_REGEX = /^[6-9][0-9]{9}$/;

/**
 * The 10 digit mobile number inside what a creator typed, or null when it is not one. Spaces and hyphens
 * are ignored, and one leading +91 or 0 is removed. Never returns the input unchanged unless it is already
 * the 10 digits.
 */
export function normalizeMobile(input: string): string | null {
  let digits = input.replace(/[\s-]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  return MOBILE_REGEX.test(digits) ? digits : null;
}

export interface MaskableShippingAddress {
  recipientName: string;
  city: string;
  state: string;
}

export interface MaskedShippingAddress {
  /** `P.S.`: the first letter of up to three words of the recipient name. */
  recipientInitials: string;
  city: string;
  state: string;
}

const MASK = '•••';
const MAX_INITIALS = 3;

/**
 * The only form of a shipping address shown to anyone but the deal's brand: the recipient's initials,
 * the city and the state (docs/BARTER_PLAN.md section 8). It takes only those three fields, so a street
 * line, the PIN code or the phone number can never come out of it.
 */
export function maskShippingAddress(address: MaskableShippingAddress): MaskedShippingAddress {
  const initials: string[] = [];
  for (const word of address.recipientName.split(/[\s.'’-]+/u)) {
    if (initials.length === MAX_INITIALS) break;
    const letter = /\p{L}/u.exec(word)?.[0];
    if (letter !== undefined) initials.push(letter.toUpperCase());
  }
  return {
    recipientInitials: initials.length > 0 ? initials.map((i) => `${i}.`).join('') : MASK,
    city: address.city,
    state: address.state,
  };
}
