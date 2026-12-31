import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  PROPOSAL_ROUTES,
  type ProposalAction,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";

/** The real routes behind the list of what a card may call. */

export type RouteHandlers = Record<
  string,
  (
    req: Request,
    context: { params: Record<string, string> }
  ) => Promise<Response>
>;

const FOLDER = join(__dirname, "../../../app/[locale]/api/dashboard");
const FILES = readdirSync(FOLDER, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith("/route.ts"))
  .map((file) => file.slice(0, -"/route.ts".length));

/** Every part is the same, or an id on the side of the folder. */
const fits = (folder: string, path: string): boolean => {
  const own = folder.split("/");
  const parts = path.split("/");
  return (
    own.length === parts.length &&
    own.every((part, at) => (part.startsWith("[") ? true : part === parts[at]))
  );
};

/** As Next does it: a folder with the name comes before one with an id. */
export const folderOf = (path: string): string | undefined =>
  FILES.filter((file) => fits(file, path)).sort(
    (a, b) => a.split("[").length - b.split("[").length
  )[0];

/** The handlers a call goes to, and the ids in its address. */
export async function routeOf({ method, path }: ProposalAction): Promise<{
  handlers: RouteHandlers;
  params: Record<string, string>;
}> {
  const wanted = path.replace(/^\/api\/dashboard\//, "");
  const isOnList = Object.values(PROPOSAL_ROUTES).some(
    (entry) =>
      entry.method === method &&
      new RegExp(`^${entry.path.replace(/\[\w+\]/g, "[\\w-]+")}$`).test(wanted)
  );
  const folder = folderOf(wanted);
  if (!isOnList || !folder) {
    throw new Error(`${method} ${path} is not on the list`);
  }
  const parts = wanted.split("/");
  return {
    handlers: await import(/* @vite-ignore */ join(FOLDER, folder, "route.ts")),
    params: Object.fromEntries(
      folder
        .split("/")
        .flatMap((part, at) =>
          part.startsWith("[") ? [[part.slice(1, -1), parts[at]]] : []
        )
    ),
  };
}
