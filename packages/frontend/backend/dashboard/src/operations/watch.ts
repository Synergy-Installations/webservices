/** Watches one request for „Betrieb“. Server only, inside the company. */
import { noteOperations } from "./notes";
import { collectSlowQueries, type SlowQuery } from "./slowQueries";

/** `name`: see `routeName`. */
export async function watched(
  name: string,
  work: () => Response | Promise<Response>
): Promise<Response> {
  const slow: SlowQuery[] = [];
  let failed = true;
  try {
    const response = await collectSlowQueries(slow, async () => work());
    failed = response.status >= 500;
    return response;
  } finally {
    await noteOperations([
      ...(failed ? [{ kind: "error" as const, name }] : []),
      ...slow.map(({ name: query, ms }) => ({
        kind: "slow" as const,
        name: `${query} · ${name}`,
        ms,
      })),
    ]);
  }
}
