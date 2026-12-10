import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWNER_LOGIN_CODE_SENT } from '@valueskins/shared';
import OwnerLoginPage from '@/app/owner/login/page';
import { OwnerPage } from './helpers/ownerPage';
import { apiError, json, mockApi } from './helpers/api';
import { setSearch } from './helpers/nav';
import { OWNER_PEOPLE_EMPTY } from './helpers/ownerPeople';
import { renderWithProviders } from './helpers/render';

const root = join(__dirname, '..');
const ownerComponents = join(root, 'components', 'owner');

describe('the owner pages and assistive technology (SPEC 12a)', () => {
  it('announces a login error when it appears', async () => {
    mockApi({ 'GET /owner/me': apiError(401, 'UNAUTHENTICATED', 'Owner login required') });
    renderWithProviders(<OwnerLoginPage />);
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter an email address like name@example.com.',
    );
  });

  it('moves the cursor to the code field when the code form opens', async () => {
    mockApi({
      'GET /owner/me': apiError(401, 'UNAUTHENTICATED', 'Owner login required'),
      'POST /owner/login/code': { ok: true, message: OWNER_LOGIN_CODE_SENT },
    });
    renderWithProviders(<OwnerLoginPage />);
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'owner@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    const code = await screen.findByLabelText('Code');
    await waitFor(() => expect(code).toHaveFocus());
  });

  it('shows the loading state as a status', async () => {
    mockApi({ 'GET /owner/me': new Promise<Response>(() => {}) as unknown as Response });
    renderWithProviders(<OwnerLoginPage />);
    expect(await screen.findByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('gives every loading placeholder a status role', () => {
    const missing: string[] = [];
    for (const name of readdirSync(ownerComponents)) {
      if (!name.endsWith('.tsx')) continue;
      const source = readFileSync(join(ownerComponents, name), 'utf8');
      for (const tag of source.match(/<[a-z]+[^<>]*aria-busy="true"[^<>]*>/g) ?? []) {
        if (!tag.includes('role="status"')) missing.push(`${name}: ${tag.slice(0, 60)}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('puts the URL value back in the search boxes when a link changes it', async () => {
    setSearch('cq=first&bq=brandone');
    let total = 0;
    const page = () => ({ items: [], nextCursor: null, total: total++ });
    // The sign-up numbers change on each load, so the section around the search box draws again.
    const signups = () => {
      const summary = OWNER_PEOPLE_EMPTY['GET /owner/users/summary'];
      return { ...summary, creators: { ...summary.creators, total: total++ } };
    };
    mockApi({
      'GET /owner/me': true,
      'GET /owner/users/summary': () => json(200, signups()),
      'GET /owner/creators': () => json(200, page()),
      'GET /owner/brands': () => json(200, page()),
    });
    const view = renderWithProviders(<OwnerPage tab="creators" />);
    expect(await screen.findByLabelText('Search creators')).toHaveValue('first');

    // A link changes the URL; the list reads it again when its data reloads.
    setSearch('cq=second&bq=brandtwo');
    await act(async () => {
      await view.client.invalidateQueries();
    });
    await waitFor(() => expect(screen.getByLabelText('Search creators')).toHaveValue('second'));
    view.unmount();

    renderWithProviders(<OwnerPage tab="brands" />);
    expect(await screen.findByLabelText('Search brands')).toHaveValue('brandtwo');
  });
});

describe('the owner phone styles (390px)', () => {
  const css = readFileSync(join(root, 'app', 'owner', 'owner.css'), 'utf8');

  it('stacks a row header like any other cell', () => {
    expect(css).toMatch(/\.dt-stack th\[scope='row'\]::before/);
  });

  it('keeps every table link at least a finger tall on phones and touch screens', () => {
    expect(css).toMatch(/\(max-width: 767px\), \(pointer: coarse\)/);
    expect(css).toMatch(/\.dt \.idc[\s\S]*?min-height: var\(--tap\)/);
  });
});

describe('nothing publishes the owner pages', () => {
  it('has no sitemap or robots file in the app', () => {
    const files = readdirSync(join(root, 'app')).filter((n) => /^(sitemap|robots)\./.test(n));
    expect(files).toEqual([]);
    expect(existsSync(join(root, 'public', 'sitemap.xml'))).toBe(false);
    expect(existsSync(join(root, 'public', 'robots.txt'))).toBe(false);
  });
});
