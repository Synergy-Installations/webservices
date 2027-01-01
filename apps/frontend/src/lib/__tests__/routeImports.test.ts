import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { expect, it } from "vitest";

/**
 * A route that gets itself back through its imports works in the tests and
 * while developing, and breaks when the site is built: whoever reads it then
 * comes before it is there. What others need of it belongs in a file next to
 * it.
 */
const API = resolve(__dirname, "../../app/[locale]/api");

const routes = readdirSync(API, { recursive: true, encoding: "utf8" })
  .filter((path) => /(^|\/)route\.tsx?$/.test(path))
  .map((path) => join(API, path));

const IMPORT = /^(?:import|export)\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)"/gm;

const known = new Map<string, string[]>();
function importsOf(file: string): string[] {
  const stored = known.get(file);
  if (stored) return stored;
  const found = Array.from(readFileSync(file, "utf8").matchAll(IMPORT))
    .map(([, path]) => resolve(dirname(file), path))
    .flatMap((path) =>
      [`${path}.ts`, `${path}.tsx`, join(path, "index.ts")]
        .filter((candidate) => existsSync(candidate))
        .slice(0, 1)
    );
  known.set(file, found);
  return found;
}

function comesBack(route: string): boolean {
  const seen = new Set<string>();
  const waiting = [...importsOf(route)];
  while (waiting.length) {
    const file = waiting.pop()!;
    if (file === route) return true;
    if (seen.has(file)) continue;
    seen.add(file);
    waiting.push(...importsOf(file));
  }
  return false;
}

it("no route imports itself through others", () => {
  expect(routes.length).toBeGreaterThan(100);
  expect(routes.filter(comesBack).map((route) => relative(API, route))).toEqual(
    []
  );
});
