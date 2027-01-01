/**
 * The company every database access belongs to. Server only: the browser
 * bundle fails on `node:async_hooks`, on purpose.
 *
 * The wrappers of the routes (api/dashboard/_company.ts) and the background
 * tasks (eachCompany.ts) open the frame; the models filter by it on their own
 * (db/utils/companyPlugin.ts). Without a frame nothing is asked or written.
 */
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The only reasons to look beyond one company, and whether changing something
 * is part of it. Creating always needs the company in the document. Every
 * place that uses a reason is listed in apps/frontend/src/lib/__tests__/companyFrame.test.ts.
 */
export const ACROSS_REASONS = {
  /** Which company does the project of this address belong to? */
  projectCompany: { mayWrite: false },
  /** In which companies does this person take part in a project? */
  ownProjects: { mayWrite: false },
  /** Which companies does this person belong to? */
  memberships: { mayWrite: false },
  /** Whose people are these? Only ids, so that a search leaves them out. */
  peopleOfOthers: { mayWrite: false },
  /** A new account takes over the entries that were made for its address. */
  accountLink: { mayWrite: true },
  /** An account was deleted: its memberships go everywhere. */
  accountDeleted: { mayWrite: true },
  /** The secret address of a calendar names the team, not the company. */
  calendarFeed: { mayWrite: false },
  /** Which companies let the operator in for help right now? */
  supportAccess: { mayWrite: false },
  /** How many people, projects and bytes each company has. Never contents. */
  companyNumbers: { mayWrite: false },
  /** Which jobs did other companies give this one, or offer this address? */
  guestAssignments: { mayWrite: false },
  /** The operator looks at the subscriptions and payments of all companies. */
  subscriptions: { mayWrite: false },
  /** The operator sees which company accepted which version of its terms. */
  legalConsents: { mayWrite: false },
  /** Which companies wait for their data, or have a package that is over? */
  dataExports: { mayWrite: false },
  /** Which companies have an import that is not finished, or is over? */
  imports: { mayWrite: false },
  /** What do the companies ask the operator? */
  helpRequests: { mayWrite: false },
  /** The secret address another program calls names the process only. */
  processHooks: { mayWrite: false },
} as const satisfies Record<string, { mayWrite: boolean }>;

export type AcrossReason = keyof typeof ACROSS_REASONS;

export type CompanyFrame =
  | {
      readonly companyId: string;
      /** See `runAsCompany`. */
      readonly confined?: boolean;
      /** The request came through an address of this company. */
      readonly atOwnAddress?: boolean;
      /** Its data go for good; see `runAsCompany`. */
      readonly isBeingDeleted?: boolean;
    }
  | { readonly across: AcrossReason; readonly mayWrite: boolean };

export class NoCompanyError extends Error {
  constructor(what = "A company is needed") {
    super(
      `${what}: no company set. Use a wrapper of api/dashboard/_company.ts or runAsCompany().`
    );
    this.name = "NoCompanyError";
  }
}

/** Data of another company was named or would have been touched. */
export class ForeignCompanyError extends Error {
  constructor(what: string) {
    super(what);
    this.name = "ForeignCompanyError";
  }
}

// One storage per process: development loads modules again after a change,
// and the models may be older than this module then.
const KEY = Symbol.for("synergie.companyFrame");
const holder = globalThis as unknown as Record<
  symbol,
  AsyncLocalStorage<CompanyFrame> | undefined
>;
const storage = (holder[KEY] ??= new AsyncLocalStorage<CompanyFrame>());

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof (value as { then?: unknown } | null)?.then === "function";

function runIn<T>(
  frame: CompanyFrame,
  work: () => T | PromiseLike<T>
): Promise<T> {
  // A Mongoose query only starts with `then`. It has to start in here, not
  // where the caller waits for it.
  return storage.run(
    frame,
    () =>
      new Promise<T>((resolve, reject) => {
        try {
          const result = work();
          if (isThenable(result)) {
            (result as PromiseLike<T>).then(resolve, reject);
          } else resolve(result);
        } catch (error) {
          reject(error);
        }
      })
  );
}

const COMPANY_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Runs the work for this company: it sees and writes only its data.
 *
 * `confined`: the request came through a domain that is not ours. Whoever
 * looks after its DNS could stand in for it, so nothing of other companies
 * is shown there, not even in the own lists of a person.
 *
 * `atOwnAddress`: also below synergie.cc („holz.synergie.cc“). The lists show
 * this company only, because the person came to it.
 *
 * `isBeingDeleted`: only for companies/deletion.ts. What otherwise nobody can
 * delete, like the Änderungsprotokoll, goes together with its company.
 */
export function runAsCompany<T>(
  companyId: string,
  work: () => T | PromiseLike<T>,
  {
    confined = false,
    atOwnAddress = false,
    isBeingDeleted = false,
  }: {
    confined?: boolean;
    atOwnAddress?: boolean;
    isBeingDeleted?: boolean;
  } = {}
): Promise<T> {
  if (typeof companyId !== "string" || !COMPANY_ID.test(companyId)) {
    return Promise.reject(new NoCompanyError("Not a company id"));
  }
  return runIn(
    {
      companyId,
      ...(confined ? { confined } : {}),
      ...(atOwnAddress ? { atOwnAddress } : {}),
      ...(isBeingDeleted ? { isBeingDeleted } : {}),
    },
    work
  );
}

/** Runs the work without the filter. Only for the reasons above. */
export function acrossCompanies<T>(
  reason: AcrossReason,
  work: () => T | PromiseLike<T>
): Promise<T> {
  const rule = Object.prototype.hasOwnProperty.call(ACROSS_REASONS, reason)
    ? ACROSS_REASONS[reason]
    : null;
  if (!rule) {
    return Promise.reject(
      new Error(`Not a reason to leave the company: ${reason}`)
    );
  }
  return runIn({ across: reason, mayWrite: rule.mayWrite }, work);
}

/** For the plugin of the models; everything else uses currentCompanyId(). */
export const companyFrame = (): CompanyFrame | undefined => storage.getStore();

/** The company of this request or task. Throws without a frame. */
export function currentCompanyId(): string {
  const frame = companyFrame();
  if (!frame || !("companyId" in frame)) throw new NoCompanyError();
  return frame.companyId;
}

/** Did this request come through an address of the company it is in? */
export const isAtOwnAddress = (): boolean => {
  const frame = companyFrame();
  return !!frame && "companyId" in frame && !!frame.atOwnAddress;
};

/** May this request only show the company it is in? */
export const isConfined = (): boolean => {
  const frame = companyFrame();
  return !!frame && "companyId" in frame && !!frame.confined;
};
