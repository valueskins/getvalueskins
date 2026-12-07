import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { users } from '../../src/db/schema/index.js';
import { closeDb, db } from './testDb.js';

/** The last migration before barter deals. */
const LAST_BEFORE_BARTER = 17;

const BRAND_ID = '00000000-0000-7000-8000-000000000001';
const OPEN_ID = '00000000-0000-7000-8000-00000000000a';
const DRAFT_ID = '00000000-0000-7000-8000-00000000000b';
const DONE_ID = '00000000-0000-7000-8000-00000000000c';

let oldFolder = '';

/** A copy of the migrations folder whose journal stops before barter deals. */
function migrationsBeforeBarter(): string {
  const folder = mkdtempSync(join(tmpdir(), 'migrations-before-barter-'));
  cpSync('drizzle', folder, { recursive: true });
  const journalPath = join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { idx: number }[] };
  journal.entries = journal.entries.filter((entry) => entry.idx <= LAST_BEFORE_BARTER);
  writeFileSync(journalPath, JSON.stringify(journal));
  return folder;
}

async function dropEverything(): Promise<void> {
  await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
  await db.execute(sql`DROP SCHEMA public CASCADE`);
  await db.execute(sql`CREATE SCHEMA public`);
}

async function insertOldDeal(id: string, shortId: string, status: string): Promise<void> {
  const published = status !== 'DRAFT';
  await db.execute(sql`
    INSERT INTO deals (id, short_id, brand_id, status, title, description, budget_paise,
      commission_base_paise, commission_gst_paise, commission_total_paise, creator_amount_paise,
      advance_paise, final_paise, application_deadline, content_upload_deadline, deal_deadline,
      published_at)
    VALUES (${id}, ${shortId}, ${BRAND_ID}, ${status}, 'Old deal', 'From before', 1000000,
      ${published ? 75000 : null}, ${published ? 13500 : null}, ${published ? 88500 : null},
      ${published ? 911500 : null}, ${published ? 273450 : null}, ${published ? 638050 : null},
      '2026-10-12', '2026-10-20', '2026-10-25',
      ${published ? '2026-10-01T00:00:00Z' : null})
  `);
}

describe('the barter migration over existing paid deals', () => {
  beforeAll(async () => {
    await dropEverything();
    oldFolder = migrationsBeforeBarter();
    await migrate(db, { migrationsFolder: oldFolder });
    await db
      .insert(users)
      .values({ id: BRAND_ID, username: 'old.brand', name: 'Old', role: 'BRAND' });
    await insertOldDeal(OPEN_ID, 'OLDOPEN1', 'OPEN');
    await insertOldDeal(DRAFT_ID, 'OLDDRAF1', 'DRAFT');
    await insertOldDeal(DONE_ID, 'OLDDONE1', 'COMPLETED');
    await migrate(db, { migrationsFolder: 'drizzle' });
  });

  afterAll(async () => {
    rmSync(oldFolder, { recursive: true, force: true });
    await dropEverything();
    await migrate(db, { migrationsFolder: 'drizzle' });
    await closeDb();
  });

  it('makes every existing deal PAID, with no guide tick invented', async () => {
    const result = await db.execute<{ kind: string; guide_accepted_at: unknown }>(
      sql`SELECT kind, guide_accepted_at FROM deals`,
    );
    expect(result.rows).toHaveLength(3);
    for (const row of result.rows) {
      expect(row.kind).toBe('PAID');
      expect(row.guide_accepted_at).toBeNull();
    }
  });

  it('lets a deal published before the tick carry on', async () => {
    await db.execute(sql`UPDATE deals SET status = 'CONFIRMED' WHERE id = ${OPEN_ID}`);
    const result = await db.execute<{ status: string }>(
      sql`SELECT status FROM deals WHERE id = ${OPEN_ID}`,
    );
    expect(result.rows[0]?.status).toBe('CONFIRMED');
  });

  it('refuses to publish an old draft without the tick, and allows it with one', async () => {
    const publish = (tick: string | null) =>
      db.execute(sql`
        UPDATE deals SET status = 'OPEN', commission_base_paise = 75000, commission_gst_paise = 13500,
          commission_total_paise = 88500, creator_amount_paise = 911500, advance_paise = 273450,
          final_paise = 638050, guide_accepted_at = ${tick}
        WHERE id = ${DRAFT_ID}
      `);
    await expect(publish(null)).rejects.toMatchObject({
      cause: expect.objectContaining({ constraint: 'deals_guide_tick_check' }),
    });
    await expect(publish('2026-10-02T00:00:00Z')).resolves.toBeDefined();
  });
});
