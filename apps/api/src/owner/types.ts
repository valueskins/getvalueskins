/** Set by `requireOwner` only. An owner session never sets `req.user`, so it never acts as a user. */
export interface OwnerSession {
  sessionId: string;
}

// Express's own types are declared via a namespace, so augmenting Request requires the same pattern.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      owner?: OwnerSession;
    }
  }
}

export {};
