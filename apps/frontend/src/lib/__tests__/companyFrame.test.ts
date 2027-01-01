import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ACROSS_REASONS } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import {
  APP,
  BACKEND,
  codeOf,
  pathTo,
  ROOT,
  short,
  sourcesIn,
  UI,
} from "./sources";

/**
 * Who may leave the company of a request. A new place belongs into these
 * lists only with a good reason: a mistake here shows one company the data
 * of another.
 */

// Reads a lot of files, which takes a while next to all the other tests.
vi.setConfig({ testTimeout: 60_000 });

const API = "apps/frontend/src/app/[locale]/api/dashboard";
const SRC = "packages/frontend/backend/dashboard/src";

/** Looks at several companies at once, and why. */
const ACROSS = [
  // Which company does the project (or request for access) belong to?
  [`${API}/_company.ts`, "projectCompany"],
  // Own lists also show projects in which the person takes part elsewhere.
  [`${API}/_ownProjects.ts`, "ownProjects"],
  [`${API}/_ownProjects.ts`, "ownProjects"],
  // A new account takes over the entries made for its confirmed address.
  [`${API}/_memberAccounts.ts`, "accountLink"],
  // An account was deleted.
  [`${API}/_accountDeletion.ts`, "accountDeleted"],
  [`${API}/_accountDeletion.ts`, "accountDeleted"],
  // How many projects somebody leaves with it.
  [`${API}/_accountDeletion.ts`, "ownProjects"],
  // Which companies does the person belong to?
  [`${SRC}/platform/companyMembers.ts`, "memberships"],
  // The same, only those with the account of the company.
  [`${SRC}/platform/companyMembers.ts`, "memberships"],
  // Leaves people out who only have to do with other companies.
  [`${SRC}/platform/people.ts`, "peopleOfOthers"],
  // The secret address of a calendar names the team only.
  [`${SRC}/scheduling/externalCalendar.ts`, "calendarFeed"],
  [`${SRC}/portal/personalCalendar.ts`, "calendarFeed"],
  // Which companies let the operator in for help right now?
  [`${SRC}/companies/supportStore.ts`, "supportAccess"],
  // Counts for the list of the operator, never contents.
  [`${SRC}/companies/forOperator.ts`, "companyNumbers"],
  // The operator: who pays what (twice), and whether a plan is in use.
  [`${SRC}/billing/operatorBilling.ts`, "subscriptions"],
  [`${SRC}/billing/operatorBilling.ts`, "subscriptions"],
  [`${SRC}/billing/operatorBilling.ts`, "subscriptions"],
  // The daily run: which company waited longest.
  [`${SRC}/billing/billingRuns.ts`, "subscriptions"],
  // Jobs others gave this company, or offered to a confirmed address.
  [`${SRC}/portal/guestJobs.ts`, "guestAssignments"],
  // The operator: which company said yes to its terms (list, taking back).
  [`${SRC}/companies/legalStore.ts`, "legalConsents"],
  [`${SRC}/companies/legalStore.ts`, "legalConsents"],
  // The background: which company waits for its data. Then each in its own.
  [`${SRC}/companies/dataExportStore.ts`, "dataExports"],
  // The background: which company has an import that goes on?
  [`${SRC}/dataImport/importWork.ts`, "imports"],
  // The operator: what do the companies ask, and which one asked this?
  [`${SRC}/companies/helpStore.ts`, "helpRequests"],
  [`${SRC}/companies/helpStore.ts`, "helpRequests"],
  // The secret address of an „Ablauf“ for other programs names only itself.
  [`${SRC}/processes/hookStore.ts`, "processHooks"],
];

/** Decides for which company something runs. */
const ENTERS = [
  // „Daten mitnehmen“: goes on in the company that asked for it.
  `${SRC}/companies/dataExportStore.ts`,
  // „Importieren“: the same.
  `${SRC}/dataImport/importWork.ts`,
  // An account goes: out of every company it belongs to.
  `${API}/_accountDeletion.ts`,
  // A company is closed for good: the operator deletes the one of the page,
  // its files go at night, and the operator hears about it.
  `${SRC}/companies/closingStore.ts`,
  `${SRC}/companies/companyFiles.ts`,
  `${SRC}/companies/deletion.ts`,
  // The terms belong to the operator, and so do mails to the companies.
  `${SRC}/companies/adminMails.ts`,
  `${SRC}/companies/legalStore.ts`,
  // Questions to the operator: answered in the company that asked, and the
  // mail about them goes to the operator. „Was ist neu“ is the operator's.
  `${SRC}/companies/helpStore.ts`,
  `${SRC}/companies/newsStore.ts`,
  // In which language somebody gets a mail: the one of their company, which
  // is a stored membership of the person the mail goes to.
  `${SRC}/helper/api/email/mailLanguage.ts`,
  // The page with the prices is the operator's, whoever links to it.
  `${SRC}/billing/pricingStore.ts`,
  "apps/frontend/src/lib/company.ts",
  // Subscriptions: the operator changes one company, the daily run and the
  // messages of the payment service each go to theirs. Mails to a company
  // come from the operator, whose settings also count for all.
  `${API}/_billing.ts`,
  `${API}/_company.ts`,
  `${API}/_ownProjects.ts`,
  // The assistant: a question about a project in which the person is a guest
  // of another company is answered there, if that company allows it.
  `${API}/assistant/_elsewhere.ts`,
  `${SRC}/companies/forOperator.ts`,
  `${SRC}/billing/billingRuns.ts`,
  `${SRC}/billing/limits.ts`,
  `${SRC}/billing/operatorBilling.ts`,
  `${SRC}/billing/subscriptionMail.ts`,
  `${SRC}/billing/subscriptionStore.ts`,
  `${SRC}/billing/subscriptionSync.ts`,
  `${SRC}/billing/withoutPlan.ts`,
  `${SRC}/builder/packages.ts`,
  `${SRC}/platform/companies.ts`,
  `${SRC}/platform/companyContext.ts`,
  `${SRC}/platform/eachCompany.ts`,
  `${SRC}/platform/featureStore.ts`,
  // Somebody sets up a company: into the new one, and the notice to and from
  // the operator.
  `${SRC}/portal/signUp.ts`,
  // A guest company and the one whose project it is: which two, says the
  // stored job. The address with the availability takes only companies there
  // was a job with.
  `${API}/guest-companies/[companyId]/availability/route.ts`,
  `${SRC}/portal/guestJobs.ts`,
  // „Abläufe“: another program starts one of the company its secret address
  // belongs to; the background goes on with a run of the company named in it.
  `${SRC}/processes/receiveHook.ts`,
  `${SRC}/trigger/processWork.ts`,
  `${SRC}/portal/guestMails.ts`,
  // The same for the company that is the customer: a stored link, or the
  // confirmed address of the person who asks.
  `${API}/customer-projects/_customerProjects.ts`,
  `${API}/customer-projects/route.ts`,
  `${SRC}/portal/customerCompany.ts`,
  // An invoice between two companies that work together: the paper of the one
  // that wrote it, and its arrival at the other.
  `${API}/incoming-invoices/[incomingId]/pdf/route.ts`,
  `${SRC}/portal/settlementStore.ts`,
  // Clerk says who came to a company or left it: the company is the stored
  // one of that organization, never one that a message names.
  `${API}/_companySignIn.ts`,
  // The calendar of a person, wherever they take part.
  `${SRC}/portal/personalCalendar.ts`,
  `${SRC}/portal/guestViews.ts`,
  `${SRC}/scheduling/externalCalendar.ts`,
  `${SRC}/trigger/extract.ts`,
  "scripts/assign-default-submit-members.ts",
  "scripts/ensure-montage-indexes.ts",
  // Only the invented company of the load test, in dashboard-dev.
  "scripts/load-test.ts",
  "scripts/montage-concurrency-check.ts",
  "scripts/update-montage-rules.ts",
];

const files = [
  ...sourcesIn(APP),
  ...sourcesIn(UI),
  ...sourcesIn(BACKEND),
  ...sourcesIn(join(ROOT, "scripts")),
];
const calls = (pattern: RegExp) =>
  files.flatMap((file) =>
    Array.from(codeOf(file).matchAll(pattern), (match) => ({
      file: short(file),
      match,
    }))
  );

describe("leaving the company", () => {
  it("happens only at the places listed here, each with its reason", () => {
    const found = calls(/\bacrossCompanies\s*(?:<[^>]*>)?\(\s*([^,)]*)/g)
      .filter(({ file }) => !file.endsWith("platform/companyContext.ts"))
      .map(({ file, match }) => [file, match[1].replace(/"/g, "")]);
    expect(found.sort()).toEqual([...ACROSS].sort());
    // No reason without a place.
    expect(new Set(ACROSS.map(([, reason]) => reason))).toEqual(
      new Set(Object.keys(ACROSS_REASONS))
    );
  });

  it("is not done under another name", () => {
    expect(calls(/\bacrossCompanies\s+as\b|=\s*acrossCompanies\b/g)).toEqual(
      []
    );
  });

  it("only a few places decide for which company something runs", () => {
    const found = new Set(
      calls(/\brunAsCompany\b\s*(?:<[^>]*>)?\(/g).map(({ file }) => file)
    );
    expect(Array.from(found).sort()).toEqual([...ENTERS].sort());
  });
});

describe("past the filter", () => {
  // The plugin only sees what goes through a model.
  const FORBIDDEN =
    /\.collection\b(?!\.collectionName)|\bestimatedDocumentCount\b|\.watch\(|\bconnection\s*\.\s*(?:db|collection|getClient)\b|\bmongoose\.model\s*(?:<[^>]*>)?\(|\.useDb\(/g;
  /** Makes the models, writes the company to old documents, and the ping. */
  const ALLOWED = [
    `${SRC}/db/utils/companyPlugin.ts`,
    `${SRC}/db/utils/defineModel.ts`,
    // Only whether it answers, for „health“.
    `${SRC}/db/utils/mongodb.ts`,
    "scripts/assign-company.ts",
  ];

  it("no code talks to the database directly", () => {
    const found = calls(FORBIDDEN)
      .filter(({ file }) => !ALLOWED.includes(file))
      .map(({ file, match }) => `${file}: ${match[0]}`);
    expect(found).toEqual([]);
  });
});

describe("the browser", () => {
  it("never loads the server side of the companies", () => {
    const context = join(BACKEND, "platform/companyContext.ts");
    const client = [
      ...sourcesIn(UI),
      ...sourcesIn(APP).filter((file) =>
        /^\s*["']use client["']/.test(codeOf(file))
      ),
    ];
    expect(client.length).toBeGreaterThan(300);
    // The search itself works: a route does get there.
    const route = join(APP, "app/[locale]/api/dashboard/me/route.ts");
    expect(pathTo(route, (path) => path === context)).not.toBeNull();
    const ways = client
      .map((file) => pathTo(file, (path) => path === context))
      .filter(Boolean);
    expect(ways).toEqual([]);
  });
});
