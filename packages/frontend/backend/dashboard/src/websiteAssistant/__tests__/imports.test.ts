import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The assistant on the website must not even be able to reach what belongs to
 * the dashboard. So this follows every import of the chat, also those that
 * are loaded later, and looks at where it ends up.
 */
const SRC = resolve(__dirname, "../..");
const PACKAGE = "@com.synergy/frontend-backend-dashboard/";
const { exports } = JSON.parse(
  readFileSync(resolve(SRC, "../package.json"), "utf8")
) as { exports: Record<string, string> };

const APP = resolve(SRC, "../../../../../apps/frontend/src");
const ROUTE = resolve(APP, "app/[locale]/api/website-assistent/route.ts");
/**
 * Says for which company every route of the app runs, and reaches all of them
 * therefore. The chat is what is behind it.
 */
const WRAPPERS = resolve(APP, "app/[locale]/api/dashboard/_company.ts");
/**
 * What everything on the platform rests on: which company, what is switched
 * on, how much may be used. They answer with a switch or a number, never with
 * something from a project, so what they need themselves is not followed.
 */
const BASIS = [
  // Which products of the Berater fit what the company offers.
  "adviser/offeredStore.ts",
  "billing/limits.ts",
  "db/utils/defineModel.ts",
  "platform/companyContext.ts",
  // Its name and address, as on its papers.
  "platform/companyIdentity.ts",
  "platform/featureStore.ts",
].map((file) => resolve(SRC, file));
const APP_FILES = [ROUTE, resolve(APP, "lib/publicForms/responses.ts")];

/** Only what the chat needs. A new folder or model has to be added by hand. */
const ALLOWED = [
  /^websiteAssistant\//,
  /^assistant\//,
  /^ai\//,
  /^adviser\//,
  /^pvConfigurator\//,
  /^rateLimit\//,
  // The switches and small helpers. No stores of the dashboard.
  /^platform\/(companyContext|companyIdentity|features|features\/[a-z]+|featureStore|inputs|money|numberPrefix|perCompany|provenance|tenant|timeLimit)\.ts$/i,
  /^billing\/limits\.ts$/,
  /^builder\/audiences\.ts$/,
  // How a sentence is translated, without the words of the dashboard.
  /^language\/(translate|days)\.ts$/,
  // Names of rights, without a database.
  /^auth\/access\.ts$/,
  /^db\/utils\/(databaseName|defineModel|mongodb)\.ts$/,
  /^db\/models\/(aiUsage|featureSettings|funding|pvPriceList|rateLimitCounter)\.ts$/,
];

const fileAt = (path: string): string | null =>
  [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile()
  ) ?? null;

/** The file behind an import; null for packages from outside. */
function target(from: string, name: string): string | null {
  if (name.startsWith(".")) {
    const file = fileAt(resolve(dirname(from), name));
    if (!file) throw new Error(`${name} in ${from} is not a file`);
    return file;
  }
  if (!name.startsWith(PACKAGE)) return null;
  const key = `./${name.slice(PACKAGE.length)}`;
  if (exports[key]) return resolve(SRC, "..", exports[key]);
  for (const [pattern, path] of Object.entries(exports)) {
    const [start, end] = pattern.split("*");
    if (end === "" && key.startsWith(start)) {
      return resolve(SRC, "..", path.replace("*", key.slice(start.length)));
    }
  }
  throw new Error(`${name} is not exported`);
}

function importsOf(file: string): string[] {
  const code = readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    // Types are gone once the code runs.
    .replace(/^(?:import|export) type [\s\S]*?from\s+"[^"]+";?/gm, "");
  const found = /(?:\bfrom|\bimport|\brequire\()\s*\(?\s*["'`]([^"'`]+)["'`]/g;
  return Array.from(code.matchAll(found), (match) => match[1]);
}

/** Every file the start reaches, with the way that leads there. */
function reachedFrom(start: string): Map<string, string[]> {
  const reached = new Map<string, string[]>([[start, []]]);
  const open = [start];
  while (open.length) {
    const file = open.pop() as string;
    if (BASIS.includes(file)) continue;
    for (const name of importsOf(file)) {
      const next = target(file, name);
      if (!next || next.endsWith(".json") || reached.has(next)) continue;
      if (next === WRAPPERS) continue;
      reached.set(next, [...(reached.get(file) ?? []), relative(SRC, file)]);
      open.push(next);
    }
  }
  return reached;
}

describe("what the assistant on the website can reach", () => {
  const reached = reachedFrom(ROUTE);
  const own = Array.from(reached.keys(), (file) => relative(SRC, file));

  it("follows the imports at all", () => {
    expect(own).toEqual(
      expect.arrayContaining([
        "websiteAssistant/tools.ts",
        "assistant/run.ts",
        // Only loaded with `await import`.
        "db/models/funding.ts",
        "db/models/pvPriceList.ts",
      ])
    );
  });

  it("stays with what is public", () => {
    const strange = Array.from(reached)
      .filter(([file]) => !APP_FILES.includes(file))
      .map(([file, way]) => ({ file: relative(SRC, file), way }))
      .filter(({ file }) => !ALLOWED.some((allowed) => allowed.test(file)));
    expect(strange).toEqual([]);
  });

  it("would notice the dashboard", () => {
    // The form is sent to a route of its own, which stores an Anfrage.
    const form = reachedFrom(resolve(dirname(ROUTE), "anfrage/route.ts"));
    expect(form.has(resolve(SRC, "db/models/submit.ts"))).toBe(true);
  });
});
