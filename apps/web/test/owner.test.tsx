import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWNER_LOGIN_CODE_SENT } from '@valueskins/shared';
import { OwnerPage } from './helpers/ownerPage';
import OwnerLoginPage from '@/app/owner/login/page';
import { metadata } from '@/app/owner/layout';
import { apiError, json, mockApi } from './helpers/api';
import { nav } from './helpers/nav';
import { renderWithProviders } from './helpers/render';

const NOT_LOGGED_IN = apiError(401, 'UNAUTHENTICATED', 'Owner login required');

const EMPTY_SUMMARY = {
  range: { from: null, to: null },
  cards: {
    paidDeals: 0,
    dealsByKind: { PAID: 0, BARTER_LOCATION: 0, BARTER_PRODUCTS: 0 },
    totalDealValuePaise: 0,
    creatorsEarnedPaise: 0,
    revenuePaise: 0,
    gstPaise: 0,
    brandsPaidPaise: 0,
    averageBudgetPaise: 0,
    averageFeePaise: 0,
    cancelledAfterFeeCount: 0,
    razorpayFeesPaise: 0,
    netPaise: 0,
  },
  months: [],
};

describe('/owner/login', () => {
  it('sends a code, then logs in with it and goes to /owner', async () => {
    const api = mockApi({
      'GET /owner/me': NOT_LOGGED_IN,
      'POST /owner/login/code': { ok: true, message: OWNER_LOGIN_CODE_SENT },
      'POST /owner/login/verify': { ok: true },
    });
    renderWithProviders(<OwnerLoginPage />);

    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: ' owner@example.test ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));

    expect(
      await screen.findByText(`${OWNER_LOGIN_CODE_SENT} It works for 10 minutes.`),
    ).toBeInTheDocument();
    expect(api.called('POST /owner/login/code')[0]!.body).toEqual({ email: 'owner@example.test' });

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner'));
    expect(api.called('POST /owner/login/verify')[0]!.body).toEqual({
      email: 'owner@example.test',
      code: '123456',
    });
  });

  it('checks the fields before sending', async () => {
    const api = mockApi({ 'GET /owner/me': NOT_LOGGED_IN });
    renderWithProviders(<OwnerLoginPage />);

    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'not an email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(
      await screen.findByText('Enter an email address like name@example.com.'),
    ).toBeInTheDocument();
    expect(api.called('POST /owner/login/code')).toHaveLength(0);
  });

  it('says a wrong code is wrong, and stays on the page', async () => {
    mockApi({
      'GET /owner/me': NOT_LOGGED_IN,
      'POST /owner/login/code': { ok: true, message: OWNER_LOGIN_CODE_SENT },
      'POST /owner/login/verify': apiError(
        400,
        'INVALID_CODE',
        'That code is incorrect or has expired',
      ),
    });
    renderWithProviders(<OwnerLoginPage />);
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'owner@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(
      await screen.findByText('That code is incorrect or has expired. Ask for a new one.'),
    ).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('shows a plain message when there were too many tries', async () => {
    mockApi({
      'GET /owner/me': NOT_LOGGED_IN,
      'POST /owner/login/code': apiError(429, 'RATE_LIMITED', 'Too many requests'),
    });
    renderWithProviders(<OwnerLoginPage />);
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'owner@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(
      await screen.findByText('Too many tries. Wait a while, then try again.'),
    ).toBeInTheDocument();
  });

  it('goes straight to /owner when already logged in', async () => {
    mockApi({ 'GET /owner/me': { ok: true } });
    renderWithProviders(<OwnerLoginPage />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner'));
  });
});

describe('/owner', () => {
  it('goes to /owner/login without an owner session', async () => {
    mockApi({ 'GET /owner/me': NOT_LOGGED_IN });
    renderWithProviders(<OwnerPage tab="overview" />);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner/login'));
    expect(screen.queryByRole('heading', { name: 'Money' })).not.toBeInTheDocument();
  });

  it('shows the sidebar with every tab and Log out, and the Overview with its money section', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'GET /owner/summary': EMPTY_SUMMARY,
      'GET /owner/deals': { items: [], nextCursor: null, total: 0 },
    });
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Money' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Owner' });
    for (const name of ['Overview', 'Money', 'Deals', 'Creators', 'Brands', 'Health']) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Instagram/ })).not.toBeInTheDocument();
  });

  it('logs out and goes to /owner/login', async () => {
    const api = mockApi({
      'GET /owner/me': { ok: true },
      'POST /owner/logout': json(200, { ok: true }),
    });
    renderWithProviders(<OwnerPage tab="overview" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/owner/login'));
    expect(api.called('POST /owner/logout')).toHaveLength(1);
  });

  it('says so when log out fails', async () => {
    mockApi({
      'GET /owner/me': { ok: true },
      'POST /owner/logout': apiError(500, 'INTERNAL', 'Something went wrong'),
    });
    renderWithProviders(<OwnerPage tab="overview" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByText('We could not log you out')).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('shows a load error with Try again when the check fails for another reason', async () => {
    mockApi({ 'GET /owner/me': apiError(500, 'INTERNAL', 'Something went wrong') });
    renderWithProviders(<OwnerPage tab="overview" />);
    expect(await screen.findByText('We could not load the owner page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe('the owner pages stay private', () => {
  it('are noindex', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it('are not linked from anywhere in the app', () => {
    const root = join(__dirname, '..');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (['node_modules', '.next', 'test', 'owner'].includes(name)) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(tsx?|css|md|json)$/.test(name)) files.push(path);
      }
    };
    walk(join(root, 'app'));
    walk(join(root, 'components'));
    walk(join(root, 'lib'));
    walk(join(root, 'content'));
    // The emails the API sends are public text too.
    walk(join(root, '..', 'api', 'src', 'email'));
    const linking = files.filter((f) => /["'`]\/owner/.test(readFileSync(f, 'utf8')));
    expect(linking.map((f) => relative(root, f))).toEqual([]);
    expect(files.some((f) => f.includes(join('api', 'src', 'email')))).toBe(true);
    expect(files.some((f) => f.includes(join('web', 'content')))).toBe(true);
  });
});
