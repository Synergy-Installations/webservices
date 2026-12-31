/**
 * The three places outside that an own domain needs: DNS, the hosting
 * (Vercel) and the login service (Clerk). Server only.
 *
 * Every answer here is about a domain somebody typed: nothing of it goes to
 * the browser except what dnsEntries() shows.
 *
 * Read on 31.12.2026: vercel.com/docs/rest-api (projects/domains) and
 * clerk.com/docs/reference/backend-api (domains).
 */
import { Resolver } from "node:dns/promises";

/** What went wrong outside, by who can do something about it. */
export type OutsideProblem =
  /** Not set up here: environment, plan, or a right of the key. */
  | "NOT_SET_UP"
  /** Belongs to another project or account there. */
  | "TAKEN"
  /** They do not accept this name. */
  | "REFUSED"
  /** No answer; later again. */
  | "UNREACHABLE";

export class OutsideError extends Error {
  constructor(
    readonly problem: OutsideProblem,
    detail: string
  ) {
    super(`${problem}: ${detail}`);
    this.name = "OutsideError";
  }
}

const TIMEOUT_MS = 8_000;

// --- DNS ---------------------------------------------------------------------

export interface Dns {
  /** TXT entries of a name; none if there is nothing. */
  txt: (name: string) => Promise<string[]>;
  /** Where a CNAME leads, in lower case, without the dot at the end. */
  cname: (name: string) => Promise<string[]>;
}

const NOTHING_THERE = ["ENODATA", "ENOTFOUND", "ENONAME", "NXDOMAIN"];

async function ask<T>(work: (dns: Resolver) => Promise<T[]>): Promise<T[]> {
  try {
    return await work(new Resolver({ timeout: 3_000, tries: 2 }));
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? "";
    if (NOTHING_THERE.includes(code)) return [];
    throw new OutsideError("UNREACHABLE", `DNS ${code}`);
  }
}

export const dns: Dns = {
  txt: async (name) =>
    (await ask((resolver) => resolver.resolveTxt(name))).map((parts) =>
      parts.join("")
    ),
  cname: async (name) =>
    (await ask((resolver) => resolver.resolveCname(name))).map(plainName),
};

export const plainName = (name: string): string =>
  name.trim().toLowerCase().replace(/\.$/, "");

// --- Calls -----------------------------------------------------------------

interface Answer {
  status: number;
  body: any;
}

async function call(
  load: typeof fetch,
  url: string,
  method: string,
  key: string,
  body?: unknown
): Promise<Answer> {
  let response: Response;
  try {
    response = await load(url, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new OutsideError(
      "UNREACHABLE",
      `${method} ${new URL(url).host} ${(error as Error)?.name ?? ""}`
    );
  }
  const answer = await response.json().catch(() => null);
  return { status: response.status, body: answer };
}

const env = (name: string): string => process.env[name]?.trim() ?? "";

// --- Hosting (Vercel) ----------------------------------------------------------

const HOSTING_NEEDS = ["VERCEL_API_TOKEN", "VERCEL_PROJECT_ID"] as const;

/** Names of the missing environment variables, for the operator. */
export const missingForHosting = (): string[] =>
  HOSTING_NEEDS.filter((name) => !env(name));

export interface Hosting {
  /** Where the domain has to point to. Also before it is added. */
  look: (host: string) => Promise<{ target: string; isPointing: boolean }>;
  /** Adds it to our project; also if it is there already. */
  add: (host: string) => Promise<HostingState>;
  /** Asks to look at the TXT entry again. */
  verify: (host: string) => Promise<HostingState>;
  remove: (host: string) => Promise<void>;
}

export interface HostingState {
  isVerified: boolean;
  /** TXT entry it asks for, if the domain is known to another account. */
  proof: { host: string; value: string } | null;
}

function hostingError({ status, body }: Answer): OutsideError {
  const detail = `Vercel ${status} ${body?.error?.code ?? ""}`;
  if ([401, 402, 403, 404].includes(status)) {
    return new OutsideError("NOT_SET_UP", detail);
  }
  if (status === 409) return new OutsideError("TAKEN", detail);
  return status === 400
    ? new OutsideError("REFUSED", detail)
    : new OutsideError("UNREACHABLE", detail);
}

const hostingState = (body: any): HostingState => {
  const asked = (
    Array.isArray(body?.verification) ? body.verification : []
  ).find((entry: any) => entry?.type === "TXT" && entry.domain && entry.value);
  return {
    isVerified: body?.verified === true,
    proof: asked
      ? { host: plainName(String(asked.domain)), value: String(asked.value) }
      : null,
  };
};

export function hosting(load: typeof fetch = fetch): Hosting {
  const missing = missingForHosting();
  const request = (
    method: string,
    version: string,
    path: string,
    {
      query = {},
      body,
    }: { query?: Record<string, string>; body?: unknown } = {}
  ): Promise<Answer> => {
    if (missing.length) {
      throw new OutsideError("NOT_SET_UP", `${missing.join(", ")} missing`);
    }
    const team = env("VERCEL_TEAM_ID");
    const search = new URLSearchParams({
      ...query,
      ...(team ? { teamId: team } : {}),
    }).toString();
    return call(
      load,
      `https://api.vercel.com/${version}/${path}${search ? `?${search}` : ""}`,
      method,
      env("VERCEL_API_TOKEN"),
      body
    );
  };
  const project = () =>
    `projects/${encodeURIComponent(env("VERCEL_PROJECT_ID"))}/domains`;

  const current = async (host: string): Promise<HostingState | null> => {
    const answer = await request(
      "GET",
      "v9",
      `${project()}/${encodeURIComponent(host)}`
    );
    if (answer.status === 404) return null;
    if (answer.status !== 200) throw hostingError(answer);
    return hostingState(answer.body);
  };

  return {
    look: async (host) => {
      const answer = await request(
        "GET",
        "v6",
        `domains/${encodeURIComponent(host)}/config`,
        { query: { projectIdOrName: env("VERCEL_PROJECT_ID") } }
      );
      if (answer.status !== 200) throw hostingError(answer);
      const { recommendedCNAME, misconfigured } = answer.body ?? {};
      const [best] = (Array.isArray(recommendedCNAME) ? recommendedCNAME : [])
        .filter((entry: any) => typeof entry?.value === "string")
        .sort((a: any, b: any) => Number(a.rank) - Number(b.rank));
      return {
        target: best ? plainName(best.value) : "",
        isPointing: misconfigured === false,
      };
    },
    add: async (host) => {
      const answer = await request("POST", "v10", project(), {
        body: { name: host },
      });
      if (answer.status === 200) return hostingState(answer.body);
      // In our project already, or in somebody else's?
      const known = [400, 409].includes(answer.status)
        ? await current(host)
        : null;
      if (known) return known;
      throw hostingError(answer);
    },
    verify: async (host) => {
      const answer = await request(
        "POST",
        "v9",
        `${project()}/${encodeURIComponent(host)}/verify`
      );
      if (answer.status === 200) return hostingState(answer.body);
      // 400: the entry is not there yet. It says again which one it is.
      if (answer.status === 400) {
        const known = await current(host);
        if (known) return known;
      }
      throw hostingError(answer);
    },
    remove: async (host) => {
      const answer = await request(
        "DELETE",
        "v9",
        `${project()}/${encodeURIComponent(host)}`
      );
      if (answer.status !== 200 && answer.status !== 404) {
        throw hostingError(answer);
      }
    },
  };
}

// --- Login service (Clerk) -------------------------------------------------------

export interface LoginDomain {
  id: string;
  /** Entries the domain needs for signing in. */
  entries: { host: string; value: string }[];
}

export interface LoginService {
  /** Makes the domain a „satellite“; also if it is one already. */
  add: (host: string) => Promise<LoginDomain>;
  remove: (id: string) => Promise<void>;
}

const loginDomain = (body: any): LoginDomain => ({
  id: String(body?.id ?? ""),
  entries: (Array.isArray(body?.cname_targets) ? body.cname_targets : [])
    .filter((entry: any) => entry?.required !== false && entry?.host)
    .map((entry: any) => ({
      host: plainName(String(entry.host)),
      value: plainName(String(entry.value)),
    })),
});

export function loginService(load: typeof fetch = fetch): LoginService {
  const request = (method: string, path: string, body?: unknown) => {
    const key = env("CLERK_SECRET_KEY");
    if (!key) throw new OutsideError("NOT_SET_UP", "CLERK_SECRET_KEY missing");
    return call(load, `https://api.clerk.com/v1/${path}`, method, key, body);
  };
  const loginError = ({ status, body }: Answer) => {
    const detail = `Clerk ${status} ${body?.errors?.[0]?.code ?? ""}`;
    // 402 and 403: the plan has no satellite domains.
    if ([401, 402, 403].includes(status)) {
      return new OutsideError("NOT_SET_UP", detail);
    }
    return [400, 404, 409, 422].includes(status)
      ? new OutsideError("REFUSED", detail)
      : new OutsideError("UNREACHABLE", detail);
  };
  return {
    add: async (host) => {
      const list = await request("GET", "domains");
      if (list.status !== 200) throw loginError(list);
      const known = (Array.isArray(list.body?.data) ? list.body.data : []).find(
        (entry: any) => entry?.name === host && entry.is_satellite === true
      );
      if (known) return loginDomain(known);
      const answer = await request("POST", "domains", {
        name: host,
        is_satellite: true,
      });
      if (answer.status !== 200) throw loginError(answer);
      return loginDomain(answer.body);
    },
    remove: async (id) => {
      const answer = await request(
        "DELETE",
        `domains/${encodeURIComponent(id)}`
      );
      if (answer.status !== 200 && answer.status !== 404) {
        throw loginError(answer);
      }
    },
  };
}
