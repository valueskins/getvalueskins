'use client';

import { SHIPPING_ADDRESS_LABELS as LABELS, type DealDetail } from '@valueskins/shared';
import { useShippingAddress } from '@/lib/api/deals';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { CopyButton } from '../CopyButton';

/** The full address and mobile number, for the deal's brand only. The API decides who gets it. */
export function ShippingAddressCard({
  deal,
  label = 'Ship to',
}: {
  deal: DealDetail;
  label?: 'Ship to' | 'Pick up from';
}) {
  const read = useShippingAddress(deal.id);
  if (read.isError) {
    return (
      <LoadError
        title="We could not load the shipping address"
        error={read.error}
        onRetry={() => void read.refetch()}
      />
    );
  }
  if (read.isPending) return <Skeleton className="h-32 w-full" />;
  const a = read.data.address;
  if (!a) return null;
  const lines = [
    a.recipientName,
    a.addressLine1,
    a.addressLine2,
    `${a.city}, ${a.state} ${a.pinCode}`,
  ].filter((line): line is string => Boolean(line));
  const mobile = `+91 ${a.mobile}`;
  return (
    <div className="card card-pad flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="t-small c-ink-2">{label}</p>
        <address className="t-body break-words not-italic">
          {lines.map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
        </address>
        <div>
          <CopyButton text={lines.join('\n')} label="Copy address" />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="t-small c-ink-2">{LABELS.mobile}</p>
        <div className="flex flex-wrap items-center gap-3">
          <p className="t-mono">{mobile}</p>
          <CopyButton text={mobile} label="Copy mobile number" />
        </div>
      </div>
    </div>
  );
}
