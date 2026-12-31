import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PROPOSAL_ROUTES } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";

const API = path.resolve(__dirname, "../../../app/[locale]/api/dashboard");

/** The folder of a route; the ids have shorter names there. */
const routeFile = (route: string): string =>
  path.join(
    API,
    route.replace("[submitId]", "[id]").replace("[bookingId]", "[id]"),
    "route.ts"
  );

describe("what the assistant may propose", () => {
  it.each(Object.entries(PROPOSAL_ROUTES))(
    "%s is a route of the dashboard",
    (_name, { method, path: route }) => {
      const file = routeFile(route);
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).toMatch(
        new RegExp(
          `^export (?:async function ${method}\\(|const ${method} = )`,
          "m"
        )
      );
    }
  );
});
