import AppLoginCode from "../db/models/appLoginCode";
import { dbConnect } from "../db/utils/mongodb";
import {
  fitsChallenge,
  LOGIN_CODE_SECONDS,
  loginHash,
  newLoginCode,
} from "./loginCode";

/** A code for the app of whoever is signed in in the browser. */
export async function createLoginCode(input: {
  clerkUserId: string;
  challenge: string;
}): Promise<string> {
  await dbConnect();
  const code = newLoginCode();
  await AppLoginCode.create({
    codeHash: loginHash(code),
    challenge: input.challenge,
    clerkUserId: input.clerkUserId,
    expiresAt: new Date(Date.now() + LOGIN_CODE_SECONDS * 1000),
  });
  return code;
}

/**
 * Whose code it is, or null. A code works once: it is gone after the first
 * try, also when the secret does not belong to it.
 */
export async function takeLoginCode(input: {
  code: string;
  verifier: string;
}): Promise<string | null> {
  await dbConnect();
  const found = await AppLoginCode.findOneAndDelete({
    codeHash: loginHash(input.code),
    // Mongo clears up old ones only once a minute.
    expiresAt: { $gt: new Date() },
  }).lean<{ clerkUserId: string; challenge: string }>();
  return found && fitsChallenge(input.verifier, found.challenge)
    ? found.clerkUserId
    : null;
}
