import type { DealShippingAddress } from '@valueskins/shared';
import { Section } from './Section';

/**
 * The creator's address as admins and the owner see it: initials, city and state only
 * (docs/BARTER_PLAN.md section 8). The API never sends them more.
 */
export function MaskedAddressSection({
  address,
  fold,
}: {
  address?: DealShippingAddress | null;
  fold?: 'phone' | 'never';
}) {
  if (!address) return null;
  const { masked } = address;
  return (
    <Section
      title="Shipping address"
      footer="Only the deal's brand sees the full address."
      fold={fold}
    >
      {masked ? (
        <p className="sec-empty">
          {masked.recipientInitials}, {masked.city}, {masked.state}
        </p>
      ) : (
        <p className="sec-empty">Not entered yet.</p>
      )}
    </Section>
  );
}
