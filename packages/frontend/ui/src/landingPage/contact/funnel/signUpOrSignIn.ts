/**
 * Whether Clerk refused a sign-up because the e-mail address already belongs
 * to an account (`form_identifier_exists`).
 */
export function isEmailTakenError(err: unknown): boolean {
  const errors =
    err && typeof err === "object" ? (err as { errors?: unknown }).errors : null;
  return (
    Array.isArray(errors) &&
    errors.some(
      (e) =>
        !!e &&
        typeof e === "object" &&
        (e as { code?: unknown }).code === "form_identifier_exists",
    )
  );
}

/**
 * Starts the funnel's e-mail code flow: sign up as before, and if Clerk says
 * the address already has an account, sign in instead. Only Clerk answers
 * whether an account exists — our own API never does, so it cannot be used to
 * probe e-mail addresses or collect user ids.
 */
export async function signUpOrSignIn<T>(
  signUp: () => Promise<T>,
  signIn: () => Promise<T>,
): Promise<T> {
  try {
    return await signUp();
  } catch (err) {
    if (!isEmailTakenError(err)) throw err;
  }
  return signIn();
}
