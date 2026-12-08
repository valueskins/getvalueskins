import type { DealDetail } from '@valueskins/shared';
import { formatDayTime } from '@/lib/dealFormat';
import { Badge, type BadgeKind } from '@/components/ui/Callout';
import { Section } from './Section';

interface Parcel {
  id: string;
  courierName: string;
  trackingId: string;
  recordedAt: string;
  disputedAt: string | null;
  disputeReason: string | null;
  doneAt: string | null;
  badge: [string, BadgeKind];
}

function ParcelSection({
  title,
  label,
  done,
  empty,
  parcels,
}: {
  title: string;
  label: string;
  done: string;
  empty: string;
  parcels: Parcel[];
}) {
  return (
    <Section title={title}>
      {parcels.length === 0 ? <p className="sec-empty">{empty}</p> : null}
      {parcels.map((p, i) => (
        <div key={p.id} className="rec">
          <p className="rec-k">
            {label} {i + 1}
          </p>
          <div className="min-w-0">
            <p className="t-small">
              {p.courierName}, <span className="rec-ref">{p.trackingId}</span>
            </p>
            <p className="rec-sub">
              Recorded {formatDayTime(p.recordedAt)}.
              {p.doneAt ? ` ${done} ${formatDayTime(p.doneAt)}.` : ''}
              {p.disputedAt ? ` Marked not received ${formatDayTime(p.disputedAt)}.` : ''}
            </p>
          </div>
          <Badge kind={p.badge[1]}>{p.badge[0]}</Badge>
          {p.disputeReason ? <p className="rec-why">{p.disputeReason}</p> : null}
        </div>
      ))}
    </Section>
  );
}

const waiting: [string, BadgeKind] = ['On the way', 'wait'];
const refused: [string, BadgeKind] = ['Not received', 'error'];

/** Every shipment and return of a products deal, oldest first, as the API sends them. */
export function DeliverySections({ deal }: { deal: DealDetail }) {
  return (
    <>
      {deal.shipments ? (
        <ParcelSection
          title="Shipments"
          label="Shipment"
          done="Received"
          empty="Nothing has been shipped yet."
          parcels={deal.shipments.map((s) => ({
            ...s,
            doneAt: s.receivedAt,
            badge:
              s.status === 'RECEIVED'
                ? ['Received', 'ok']
                : s.status === 'NOT_RECEIVED'
                  ? refused
                  : waiting,
          }))}
        />
      ) : null}
      {deal.returns ? (
        <ParcelSection
          title="Returns"
          label="Return"
          done="Returned"
          empty="Nothing has been sent back yet."
          parcels={deal.returns.map((r) => ({
            ...r,
            doneAt: r.returnedAt,
            badge:
              r.status === 'RETURNED'
                ? ['Returned', 'ok']
                : r.status === 'NOT_RECEIVED'
                  ? refused
                  : waiting,
          }))}
        />
      ) : null}
    </>
  );
}
