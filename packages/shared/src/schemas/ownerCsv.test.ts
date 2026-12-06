import { describe, expect, it } from 'vitest';
import {
  OWNER_CSV_SECTIONS,
  ownerCsvFilename,
  ownerExportBrandsQuerySchema,
  ownerExportCreatorsQuerySchema,
  ownerExportDealsQuerySchema,
  ownerExportMonthsQuerySchema,
} from './ownerCsv.js';

describe('ownerCsvFilename', () => {
  it('names the section and the range', () => {
    expect(ownerCsvFilename('deals', { from: '2026-10-01', to: '2026-10-31' })).toBe(
      'valueskins-deals-2026-10-01-2026-10-31.csv',
    );
  });

  it('says all-time for all time', () => {
    for (const section of OWNER_CSV_SECTIONS) {
      expect(ownerCsvFilename(section, null)).toBe(`valueskins-${section}-all-time.csv`);
    }
  });
});

describe('the export queries', () => {
  it('take the filters of the list on screen and no cursor', () => {
    expect(
      ownerExportDealsQuerySchema.safeParse({
        status: 'COMPLETED',
        q: '@brand',
        showHidden: 'true',
      }).success,
    ).toBe(true);
    expect(ownerExportDealsQuerySchema.safeParse({ cursor: 'x' }).success).toBe(false);
    expect(
      ownerExportCreatorsQuerySchema.safeParse({ q: 'a', city: 'Pune', onboarded: 'false' })
        .success,
    ).toBe(true);
    expect(ownerExportCreatorsQuerySchema.safeParse({ cursor: 'x' }).success).toBe(false);
    expect(ownerExportBrandsQuerySchema.safeParse({ q: 'a' }).success).toBe(true);
    expect(ownerExportBrandsQuerySchema.safeParse({ city: 'Pune' }).success).toBe(false);
    expect(ownerExportMonthsQuerySchema.safeParse({ q: 'a' }).success).toBe(false);
  });

  it('take both dates or neither, in order', () => {
    for (const schema of [
      ownerExportDealsQuerySchema,
      ownerExportMonthsQuerySchema,
      ownerExportCreatorsQuerySchema,
      ownerExportBrandsQuerySchema,
    ]) {
      expect(schema.safeParse({ from: '2026-10-01', to: '2026-10-31' }).success).toBe(true);
      expect(schema.safeParse({ from: '2026-10-01' }).success).toBe(false);
      expect(schema.safeParse({ from: '2026-11-01', to: '2026-10-31' }).success).toBe(false);
    }
  });
});
