/** The creators and brands routes of /owner with nobody in them, for tests of the other sections. */
export const OWNER_PEOPLE_EMPTY = {
  'GET /owner/users/summary': {
    range: { from: null, to: null },
    creators: {
      total: 0,
      deleted: 0,
      onboarded: 0,
      emailVerified: 0,
      active7Days: 0,
      active30Days: 0,
      upiSaved: 0,
      byCity: [],
      byGender: [],
      byAge: [],
      byFollowers: [],
    },
    brands: {
      total: 0,
      deleted: 0,
      onboarded: 0,
      emailVerified: 0,
      active7Days: 0,
      active30Days: 0,
      billingAdded: 0,
      gstinAdded: 0,
      byBillingState: [],
    },
    months: [],
  },
  'GET /owner/creators': { items: [], nextCursor: null, total: 0 },
  'GET /owner/brands': { items: [], nextCursor: null, total: 0 },
};
