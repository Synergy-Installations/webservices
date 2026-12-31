/**
 * For tests that read the code itself: which files there are and what each
 * of them loads when it runs.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";

export const ROOT = resolve(__dirname, "../../../../..");
export const APP = join(ROOT, "apps/frontend/src");
export const UI = join(ROOT, "packages/frontend/ui/src");
export const BACKEND = join(ROOT, "packages/frontend/backend/dashboard/src");

/** Path from the root of the repository. */
export const short = (file: string): string => relative(ROOT, file);

/** All .ts and .tsx files below a folder, without tests. */
export function sourcesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      return ["__tests__", "node_modules"].includes(entry.name)
        ? []
        : sourcesIn(path);
    }
    return /\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

const read = new Map<string, string>();
export function textOf(file: string): string {
  if (!read.has(file)) read.set(file, readFileSync(file, "utf8"));
  return read.get(file)!;
}

/** The code without comments. */
export const codeOf = (file: string): string =>
  textOf(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");

const PACKAGES: Record<string, string> = {
  "@com.synergy/frontend-backend-dashboard":
    "packages/frontend/backend/dashboard",
  "@com.synergy/frontend-ui": "packages/frontend/ui",
};
const exportsOf = Object.fromEntries(
  Object.entries(PACKAGES).map(([name, folder]) => [
    name,
    JSON.parse(readFileSync(join(ROOT, folder, "package.json"), "utf8"))
      .exports as Record<string, string>,
  ])
);

const asFile = (path: string): string | null =>
  [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`]
    .filter((candidate) => /\.tsx?$/.test(candidate))
    .find(
      (candidate) => existsSync(candidate) && statSync(candidate).isFile()
    ) ?? null;

/** Null: not a file of ours. */
function resolveImport(from: string, name: string): string | null {
  if (name.startsWith(".")) return asFile(resolve(dirname(from), name));
  const pkg = Object.keys(PACKAGES).find(
    (known) => name === known || name.startsWith(`${known}/`)
  );
  if (!pkg) return null;
  const wanted = `.${name.slice(pkg.length)}`;
  for (const [pattern, target] of Object.entries(exportsOf[pkg])) {
    const [start, end] = pattern.split("*");
    if (pattern === wanted) return asFile(join(ROOT, PACKAGES[pkg], target));
    if (end === undefined || !wanted.startsWith(start)) continue;
    const found = asFile(
      join(ROOT, PACKAGES[pkg], target.replace("*", wanted.slice(start.length)))
    );
    if (found) return found;
  }
  return null;
}

const loaded = new Map<string, string[]>();

/** What this file loads: imports of types alone are gone, as in the build. */
function importsOf(file: string): string[] {
  if (!loaded.has(file)) {
    const { outputText } = ts.transpileModule(textOf(file), {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.Preserve,
        isolatedModules: true,
        removeComments: true,
      },
    });
    const names = Array.from(
      outputText.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"'\n]+)\1/g),
      (match) => match[2]
    );
    loaded.set(
      file,
      names
        .map((name) => resolveImport(file, name))
        .filter((path): path is string => !!path)
    );
  }
  return loaded.get(file)!;
}

/** The way from a file to one that matches, or null. */
export function pathTo(
  file: string,
  isTarget: (file: string) => boolean,
  /** What such a file loads does not count. */
  isBorder: (file: string) => boolean = () => false
): string[] | null {
  const before = new Map<string, string | null>([[file, null]]);
  const waiting = [file];
  while (waiting.length) {
    const current = waiting.shift()!;
    if (isTarget(current)) {
      const path: string[] = [];
      for (let at: string | null = current; at; at = before.get(at) ?? null) {
        path.unshift(short(at));
      }
      return path;
    }
    if (isBorder(current)) continue;
    for (const next of importsOf(current)) {
      if (before.has(next)) continue;
      before.set(next, current);
      waiting.push(next);
    }
  }
  return null;
}
