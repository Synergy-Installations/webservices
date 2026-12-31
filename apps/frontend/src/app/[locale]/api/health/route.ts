import { pingDatabase } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { timeLimit } from "@com.synergy/frontend-backend-dashboard/platform/timeLimit";
import { withoutCompany } from "../../../../lib/company";

/** Without this, Next would answer with what it found while building. */
export const dynamic = "force-dynamic";

const LIMIT_MS = 5_000;
/** Many questions at once ask the database only once. */
const KEPT_MS = 5_000;
let last: { isOk: boolean; at: number } | null = null;

async function isReachable(): Promise<boolean> {
  try {
    await timeLimit(LIMIT_MS)(pingDatabase);
    return true;
  } catch (error) {
    console.error("HEALTH_DATABASE", (error as Error | null)?.name);
    return false;
  }
}

/**
 * For a service that watches the platform: 200 if the website runs and the
 * database answers, else 503. Says nothing else to anybody.
 */
async function handleGet() {
  if (!last || Date.now() - last.at > KEPT_MS) {
    last = { isOk: await isReachable(), at: Date.now() };
  }
  return Response.json(
    { ok: last.isOk },
    {
      status: last.isOk ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export const GET = withoutCompany("health", handleGet);
