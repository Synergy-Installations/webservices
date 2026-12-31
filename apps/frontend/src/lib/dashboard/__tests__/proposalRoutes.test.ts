import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PROPOSAL_ROUTES } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { folderOf } from "../testing/proposalRoute";

const API = path.resolve(__dirname, "../../../app/[locale]/api/dashboard");

describe("what the assistant may propose", () => {
  it.each(Object.entries(PROPOSAL_ROUTES))(
    "%s is a route of the dashboard",
    (_name, { method, path: route }) => {
      const folder = folderOf(route);
      expect(folder).toBeDefined();
      expect(readFileSync(path.join(API, folder!, "route.ts"), "utf8")).toMatch(
        new RegExp(
          `^export (?:async function ${method}\\(|const ${method} = )`,
          "m"
        )
      );
    }
  );
});
