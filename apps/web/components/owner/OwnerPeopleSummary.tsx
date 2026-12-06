'use client';

import type { OwnerBreakdownItem, OwnerUsersSummaryResponse } from '@valueskins/shared';
import { formatCount } from '@/lib/format';
import { monthLabel } from './OwnerMoney';

type People = OwnerUsersSummaryResponse['creators'] | OwnerUsersSummaryResponse['brands'];
type Month = OwnerUsersSummaryResponse['months'][number];

function Card({ label, hint, value }: { label: string; hint: string; value: number }) {
  return (
    <div className="owner-card">
      <dt className="owner-card-label">{label}</dt>
      <dd className="owner-card-value hm-num">{formatCount(value)}</dd>
      <dd className="hm-small">{hint}</dd>
    </div>
  );
}

/** The counts both groups have (SPEC 12a). */
function CommonCards({ people, noun }: { people: People; noun: string }) {
  return (
    <>
      <Card
        label="Total"
        hint={`${noun} that signed up and still have an account`}
        value={people.total}
      />
      <Card
        label="Finished onboarding"
        hint="Completed the profile steps"
        value={people.onboarded}
      />
      <Card
        label="Verified email"
        hint="Confirmed their email address"
        value={people.emailVerified}
      />
      <Card
        label="Active in the last 7 days"
        hint="Opened the app in the last 7 days"
        value={people.active7Days}
      />
      <Card
        label="Active in the last 30 days"
        hint="Opened the app in the last 30 days"
        value={people.active30Days}
      />
    </>
  );
}

/** One breakdown as a small table, with a count for each line. */
export function OwnerBreakdown({ title, items }: { title: string; items: OwnerBreakdownItem[] }) {
  return (
    <div className="owner-panel owner-breakdown">
      <table className="owner-table">
        <caption className="owner-breakdown-title">{title}</caption>
        <thead>
          <tr>
            <th scope="col">{title}</th>
            <th scope="col" className="num">
              People
            </th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 ? (
            <tr>
              <td colSpan={2} className="c-ink-3">
                Nobody yet
              </td>
            </tr>
          ) : (
            items.map((item) => (
              <tr key={item.label}>
                <th scope="row">{item.label}</th>
                <td className="num hm-num">{formatCount(item.count)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function Deleted({ count, noun }: { count: number; noun: string }) {
  return (
    <p className="hm-small owner-deleted">
      {count === 1
        ? `1 deleted ${noun} account, not listed`
        : `${formatCount(count)} deleted ${noun} accounts, not listed`}
    </p>
  );
}

export function OwnerCreatorsSummary({
  creators,
}: {
  creators: OwnerUsersSummaryResponse['creators'];
}) {
  return (
    <div className="owner-people">
      <h3 className="hm-h3">Creators</h3>
      <dl className="owner-cards">
        <CommonCards people={creators} noun="Creators" />
        <Card label="Saved a UPI ID" hint="Can be paid by a brand" value={creators.upiSaved} />
      </dl>
      <Deleted count={creators.deleted} noun="creator" />
      <div className="owner-breakdowns">
        <OwnerBreakdown title="City" items={creators.byCity} />
        <OwnerBreakdown title="Gender" items={creators.byGender} />
        <OwnerBreakdown title="Age" items={creators.byAge} />
        <OwnerBreakdown title="Followers" items={creators.byFollowers} />
      </div>
    </div>
  );
}

export function OwnerBrandsSummary({ brands }: { brands: OwnerUsersSummaryResponse['brands'] }) {
  return (
    <div className="owner-people">
      <h3 className="hm-h3">Brands</h3>
      <dl className="owner-cards">
        <CommonCards people={brands} noun="Brands" />
        <Card
          label="Billing details added"
          hint="Can have a tax invoice"
          value={brands.billingAdded}
        />
        <Card label="GSTIN added" hint="Gave a GST number" value={brands.gstinAdded} />
      </dl>
      <Deleted count={brands.deleted} noun="brand" />
      <div className="owner-breakdowns">
        <OwnerBreakdown title="Billing state" items={brands.byBillingState} />
      </div>
    </div>
  );
}

const BAR = 10;
const BAR_GAP = 2;
const GAP = 8;
const HEIGHT = 100;
const SLOT = BAR * 2 + BAR_GAP;
/** A short range keeps a year's worth of slots, so one month is a narrow pair of bars. */
const MIN_SLOTS = 12;

/**
 * Sign-ups of each month as pairs of bars in plain SVG: creators in ink, brands in grey. Screen
 * readers get the same numbers as text, in the description.
 */
export function OwnerSignupChart({ months }: { months: Month[] }) {
  const max = Math.max(0, ...months.map((m) => Math.max(m.creators, m.brands)));
  const width = Math.max(months.length, MIN_SLOTS) * (SLOT + GAP) - GAP;
  const height = (n: number) => (max === 0 ? 0 : Math.max((n / max) * HEIGHT, n ? 1 : 0));
  const description = months
    .map(
      (m) =>
        `${monthLabel(m.month)}: ${formatCount(m.creators)} creators, ${formatCount(m.brands)} brands`,
    )
    .join('; ');
  const first = months[0];
  const last = months[months.length - 1];
  return (
    <figure className="owner-chart">
      <svg
        role="img"
        aria-labelledby="owner-signup-chart-title owner-signup-chart-desc"
        viewBox={`0 0 ${width} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="owner-chart-svg"
      >
        <title id="owner-signup-chart-title">Sign-ups by month</title>
        <desc id="owner-signup-chart-desc">{description}</desc>
        {months.map((m, i) => {
          const x = i * (SLOT + GAP);
          const creators = height(m.creators);
          const brands = height(m.brands);
          return (
            <g key={m.month}>
              <rect
                x={x}
                y={HEIGHT - creators}
                width={BAR}
                height={creators}
                className="owner-chart-bar"
              />
              <rect
                x={x + BAR + BAR_GAP}
                y={HEIGHT - brands}
                width={BAR}
                height={brands}
                className="owner-chart-bar owner-chart-bar-brand"
              />
            </g>
          );
        })}
      </svg>
      <figcaption className="owner-chart-axis hm-small" aria-hidden="true">
        <span className="owner-legend">
          <span className="owner-swatch" /> Creators
        </span>{' '}
        <span className="owner-legend">
          <span className="owner-swatch owner-swatch-brand" /> Brands
        </span>
        {first && last
          ? ` ${months.length > 1 ? `${monthLabel(first.month)} to ${monthLabel(last.month)}, oldest on the left` : monthLabel(first.month)}`
          : null}
      </figcaption>
    </figure>
  );
}

/** Sign-ups month by month, newest first, in India Standard Time. */
export function OwnerSignupTable({ months }: { months: Month[] }) {
  return (
    <div className="owner-table-wrap" role="region" aria-label="Sign-ups by month" tabIndex={0}>
      <table className="owner-table">
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col" className="num">
              Creators
            </th>
            <th scope="col" className="num">
              Brands
            </th>
          </tr>
        </thead>
        <tbody>
          {[...months].reverse().map((m) => (
            <tr key={m.month}>
              <th scope="row">{monthLabel(m.month)}</th>
              <td className="num hm-num">{formatCount(m.creators)}</td>
              <td className="num hm-num">{formatCount(m.brands)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
