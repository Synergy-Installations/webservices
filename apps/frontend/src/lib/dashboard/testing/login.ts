/**
 * Stands in for Clerk in tests: who is logged in is in a header of the
 * request, as with the real one. Without imports, so that it can be loaded
 * from `vi.mock`.
 */
export const login = {
  header: "x-test-user",
  /** What `headers()` of Next answers while a card is carried out. */
  current: new Headers(),
};

export const clerk = {
  getAuth: (req: { headers: Headers }) => ({
    userId: req.headers.get(login.header),
  }),
  clerkClient: async () => ({
    users: {
      getUser: async (userId: string) => ({
        id: userId,
        privateMetadata: {},
        publicMetadata: {},
        primaryEmailAddressId: "1",
        emailAddresses: [
          {
            id: "1",
            emailAddress: `${userId.replace("user_", "")}@example.com`,
            verification: { status: "verified" },
          },
        ],
        phoneNumbers: [],
      }),
    },
  }),
};
