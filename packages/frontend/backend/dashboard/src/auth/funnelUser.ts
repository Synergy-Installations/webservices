/**
 * The user document the public funnel creates before the e-mail address is
 * verified — pure logic, the route only runs the query.
 *
 * Anyone can call that route, so it must not reveal whether an address
 * already has a user: one upsert that only ever inserts, the same answer for
 * new and known addresses, and never an id. After the e-mail code the server
 * takes the document over by the verified address (Clerk webhook, or the
 * first dashboard request via `getAccessContextForUserId`).
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (value: unknown, max = 200) =>
  typeof value === "string" ? value.trim().slice(0, max) : undefined;

/** Exact, case-insensitive match on the stored e-mail address. */
export function emailAddressFilter(emailAddress: string) {
  const escaped = emailAddress.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { emailAddress: { $regex: `^${escaped}$`, $options: "i" } };
}

/**
 * Filter and update for the funnel's `POST /api/dashboard/users`, or `null`
 * without a valid e-mail address. Only `$setOnInsert`: a user that already
 * exists for the address is never changed. Rights, Montageteam, Clerk link and
 * verification state can never be set here.
 */
export function funnelUserUpsert(body: unknown) {
  const input = (
    body && typeof body === "object" ? body : {}
  ) as Record<string, unknown>;
  // Stored as typed; lookups ignore case.
  const emailAddress = str(input.emailAddress);
  if (!emailAddress || !EMAIL.test(emailAddress)) return null;

  return {
    filter: emailAddressFilter(emailAddress),
    update: {
      $setOnInsert: {
        status: "missing_requirements" as const,
        emailAddress,
        firstName: str(input.firstName) ?? null,
        lastName: str(input.lastName) ?? null,
        phoneNumber: str(input.phoneNumber, 50) ?? null,
      },
    },
  };
}
