/** An error whose message is written for the visitor. */
export class VisitorError extends Error {}

/** The sentence for the visitor in a failed answer of our API, if it has one. */
export async function serverMessage(response: Response): Promise<string | null> {
  try {
    const { message } = await response.clone().json();
    return typeof message === "string" && message ? message : null;
  } catch {
    return null;
  }
}

/** What to show for an error: the plain sentence, or the technical text. */
export function errorText(error: unknown): string {
  return error instanceof VisitorError ? error.message : String(error);
}
