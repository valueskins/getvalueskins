import { z } from 'zod';

/** The address typed on /owner/login. Surrounding spaces are dropped; case is ignored on comparison. */
const ownerEmail = z.string().trim().max(320).email();

/** POST /api/owner/login/code (SPEC 12a) */
export const ownerLoginCodeSchema = z
  .object({
    email: ownerEmail,
  })
  .strict();

export type OwnerLoginCodeInput = z.infer<typeof ownerLoginCodeSchema>;

/** POST /api/owner/login/verify (SPEC 12a) */
export const ownerLoginVerifySchema = z
  .object({
    email: ownerEmail,
    code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
  })
  .strict();

export type OwnerLoginVerifyInput = z.infer<typeof ownerLoginVerifySchema>;

/** The answer of every owner route that has nothing else to say (SPEC 12a). */
export interface OwnerOkResponse {
  ok: true;
  message?: string;
}
