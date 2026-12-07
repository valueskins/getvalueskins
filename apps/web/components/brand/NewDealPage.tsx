'use client';

import {
  BARTER_DEAL_LABEL,
  BARTER_LOCATION_LABEL,
  BARTER_PRODUCTS_LABEL,
  NORMAL_DEAL_LABEL,
} from '@valueskins/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useConfig } from '@/lib/api/queries';
import { PageSkeleton } from '@/components/ui/Skeleton';
import { DealForm } from './DealForm';

interface Choice {
  type: string;
  label: string;
  text: string;
}

const FIRST: Choice[] = [
  {
    type: 'normal',
    label: NORMAL_DEAL_LABEL,
    text: 'You pay the creator for the content, by UPI.',
  },
  {
    type: 'barter',
    label: BARTER_DEAL_LABEL,
    text: 'The creator gets products or a visit. Money is optional.',
  },
];

const SECOND: Choice[] = [
  {
    type: 'location',
    label: BARTER_LOCATION_LABEL,
    text: 'The creator comes to a place you name.',
  },
  { type: 'products', label: BARTER_PRODUCTS_LABEL, text: 'You send products to the creator.' },
];

function Choices({ question, choices }: { question: string; choices: Choice[] }) {
  return (
    <div className="page">
      <nav aria-label="Breadcrumb" className="mb-3">
        <Link href="/campaigns" className="t-small inline-flex min-h-8 items-center">
          Campaigns
        </Link>
      </nav>
      <div className="page-head">
        <div className="flex flex-col gap-1.5">
          <h1 className="t-h1">Post a deal</h1>
          <p className="t-body c-ink-2">{question}</p>
        </div>
      </div>
      <ul className="m-0 grid max-w-[720px] list-none gap-4 p-0 md:grid-cols-2">
        {choices.map((c) => (
          <li key={c.type} className="flex">
            <Link
              href={`/campaigns/new?type=${c.type}`}
              className="card card-pad w-full no-underline"
            >
              <span className="t-h3 block">{c.label}</span>
              <span className="t-small c-ink-2 mt-1.5 block">{c.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * `/campaigns/new`: the kind of deal comes first (docs/BARTER_PLAN.md section 2), kept in `?type=`.
 * While barter deals are closed for this brand there is nothing to choose, so the normal form opens.
 */
export function NewDealPage() {
  const config = useConfig();
  const type = useSearchParams()?.get('type');
  if (config.isPending) return <PageSkeleton />;
  if (!config.data?.barterOpen) return <DealForm key="PAID" draft={null} />;
  if (type === 'normal') return <DealForm key="PAID" draft={null} />;
  if (type === 'location')
    return <DealForm key="BARTER_LOCATION" draft={null} kind="BARTER_LOCATION" />;
  if (type === 'products')
    return <DealForm key="BARTER_PRODUCTS" draft={null} kind="BARTER_PRODUCTS" />;
  if (type === 'barter')
    return <Choices question="Where does the barter happen?" choices={SECOND} />;
  return <Choices question="Which kind of deal is it?" choices={FIRST} />;
}
