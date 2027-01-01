import { basename, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  APP,
  BACKEND,
  codeOf,
  pathTo,
  short,
  sourcesIn,
} from "../../__tests__/sources";

/**
 * Every route says for which company it runs (api/dashboard/_company.ts).
 * A new route without a login, or one that works without a company, belongs
 * into the lists here.
 */

// Reads a lot of files, which takes a while next to all the other tests.
vi.setConfig({ testTimeout: 60_000 });

const WRAPPERS = [
  "projectRoute",
  "companyRoute",
  "publicRoute",
  "formRoute",
  "operatorRoute",
  "assistantRoute",
  "withoutCompany",
];
const METHODS = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS";

/** They read it through lib/publicForms/ownFormPage.ts. */
const FORM_PAGES = [
  "apps/frontend/src/app/[locale]/f/[company]/[slug]/einbetten/page.tsx",
  "apps/frontend/src/app/[locale]/f/[company]/[slug]/page.tsx",
];

/** Without the start they all share. */
const nameOf = (file: string): string =>
  short(file)
    .replace("apps/frontend/src/app/", "")
    .replace("[locale]/api/", "")
    .replace("/route.ts", "");

const files = sourcesIn(join(APP, "app"));
const routes = files.filter((file) => /^route\.tsx?$/.test(basename(file)));

/** `METHOD wrapper rest` for every method a route exports. */
const exportsOf = (file: string) =>
  Array.from(
    codeOf(file).matchAll(
      new RegExp(
        `export const (${METHODS})\\s*=\\s*(\\w+)\\(([\\s\\S]*?)\\);`,
        "g"
      )
    ),
    ([, method, wrapper, args]) => ({ method, wrapper, args })
  );
const all = routes.flatMap((file) =>
  exportsOf(file).map((found) => ({ route: nameOf(file), ...found }))
);
const routesWith = (test: (entry: (typeof all)[number]) => boolean) =>
  all
    .filter(test)
    .map(({ method, route }) => `${method} ${route}`)
    .sort();

describe("routes", () => {
  it("export every method through one of the wrappers", () => {
    expect(routes.length).toBeGreaterThan(120);
    const wrong: string[] = [];
    for (const file of routes) {
      const code = codeOf(file);
      // Every way to export a method, also `export { x as GET }`.
      const named = Array.from(
        code.matchAll(
          new RegExp(
            `export\\s+(?:async\\s+)?(?:function\\*?|const|let|var)\\s+(${METHODS})\\b|\\bas\\s+(${METHODS})\\b|export\\s*\\{[^}]*\\b(${METHODS})\\b`,
            "g"
          )
        )
      );
      const wrapped = exportsOf(file).filter(({ wrapper }) =>
        WRAPPERS.includes(wrapper)
      );
      if (!wrapped.length || named.length !== wrapped.length) {
        wrong.push(nameOf(file));
      }
      if (/export\s*(?:\*|default)/.test(code)) wrong.push(nameOf(file));
    }
    expect(wrong).toEqual([]);
  });

  it("take the wrapper from where it is made", () => {
    for (const file of routes) {
      const code = codeOf(file);
      for (const { wrapper } of exportsOf(file)) {
        const source =
          wrapper === "withoutCompany" ? /lib\/company"/ : /\/_company"/;
        const line = code
          .match(/import\s*\{[^}]*\}\s*from\s*"[^"]+"/g)
          ?.find((entry) => new RegExp(`\\b${wrapper}\\b`).test(entry));
        expect(line, nameOf(file)).toMatch(source);
      }
    }
  });

  it("everything about one project runs in its company", () => {
    const project = all.filter(({ route }) =>
      /^dashboard\/submits\/\[id\]/.test(route)
    );
    expect(project.length).toBeGreaterThan(60);
    expect(project.filter(({ wrapper }) => wrapper !== "projectRoute")).toEqual(
      []
    );
    // One address names a request instead of the project.
    expect(
      routesWith(
        ({ wrapper, route }) =>
          wrapper === "projectRoute" &&
          !route.startsWith("dashboard/submits/[id]")
      )
    ).toEqual(["POST dashboard/access-requests/[requestId]"]);
  });

  it("the administration of the platform is for the operator only", () => {
    expect(routesWith(({ wrapper }) => wrapper === "operatorRoute")).toEqual(
      routesWith(({ route }) => route.startsWith("dashboard/operator/"))
    );
    expect(
      routesWith(({ wrapper }) => wrapper === "operatorRoute").length
    ).toBeGreaterThan(0);
  });

  it("conversations with the assistant belong to one company", () => {
    const own = [
      "DELETE dashboard/assistant",
      "DELETE dashboard/assistant/chats/[chatId]",
      "DELETE dashboard/assistant/files",
      "GET dashboard/assistant",
      "GET dashboard/assistant/chats",
      "GET dashboard/assistant/chats/[chatId]",
      "GET dashboard/assistant/chats/download",
      "GET dashboard/assistant/files",
      "GET dashboard/assistant/status",
      "PATCH dashboard/assistant/chats/[chatId]",
      "PATCH dashboard/assistant/files",
      "POST dashboard/assistant",
      "POST dashboard/assistant/chats/[chatId]",
      "POST dashboard/assistant/decision",
      "POST dashboard/assistant/files",
      "POST dashboard/assistant/stop",
    ];
    expect(routesWith(({ wrapper }) => wrapper === "assistantRoute")).toEqual(
      own
    );
    expect(
      routesWith(({ route }) => route.startsWith("dashboard/assistant"))
    ).toEqual(own);
  });

  it("only these work without a login", () => {
    expect(routesWith(({ wrapper }) => wrapper === "publicRoute")).toEqual(
      [
        "GET funnel/montage/availability",
        "GET legal/[textId]",
        "GET sitemap.xml",
        "GET website-assistent/status",
        // The app gets its account for a code and its own secret.
        "POST app/login/token",
        // After signing out: only takes a phone away, by its secret address.
        "DELETE app/devices",
        "POST website-assistent",
        "POST website-assistent/anfrage",
        // Browsers report what the content policy does not allow.
        "POST content-policy",
        "POST contact/submitForm",
        "POST contact/submitFunnel",
        "POST dashboard/submits",
        "POST dashboard/users",
        "POST energieberater/anfrage",
        "POST funnel/extract",
        "POST funnel/montage/book",
        "POST pv-konfigurator/anfrage",
        "POST pv-konfigurator/richtwert",
        "POST storage/generate_presigned_upload_url",
        "POST storage/upload-token",
      ].sort()
    );
  });

  it("the company in the path counts for own questionnaires only", () => {
    const own = [
      "GET forms/[company]/[slug]/frame",
      "POST forms/[company]/[slug]/count",
      "POST forms/[company]/[slug]/dates",
      "POST forms/[company]/[slug]/price",
      "POST forms/[company]/[slug]/submit",
      "POST forms/[company]/[slug]/upload",
    ];
    expect(routesWith(({ wrapper }) => wrapper === "formRoute")).toEqual(own);
    expect(routesWith(({ route }) => /^forms\//.test(route))).toEqual(own);
  });

  it("only these look after the company themselves", () => {
    expect(
      all
        .filter(({ wrapper }) => wrapper === "withoutCompany")
        .map(({ route, args }) => [route, args.split(",")[0].trim()])
        .sort()
    ).toEqual(
      [
        ["[locale]/llms.txt", '"fixedText"'],
        [".well-known/apple-app-site-association", '"fixedText"'],
        [".well-known/assetlinks.json", '"fixedText"'],
        ["webflow", '"fixedText"'],
        ["dashboard/users/webhooks", '"webhook"'],
        ["dashboard/billing/webhook", '"webhook"'],
        // Another program starts an „Ablauf“, by its secret address.
        ["ablauf/[token]", '"webhook"'],
        ["dashboard/billing/daily", '"schedule"'],
        ["montage/ics/[token]", '"calendarFeed"'],
        ["personal-calendar/[token]", '"calendarFeed"'],
        // The middleware asks what opens under an address.
        ["company-address", '"address"'],
        ["company-logo/[companyId]/[file]", '"logo"'],
        ["health", '"health"'],
      ].sort()
    );
  });

  it("only these still work in a company that is read-only or closed", () => {
    expect(routesWith(({ args }) => args.includes("inReadOnly"))).toEqual(
      [
        // Asking for help.
        "POST dashboard/settings/support",
        // Not a change of the company: what somebody has read.
        "POST dashboard/submits/[id]/messages/read",
        "POST dashboard/notices/read",
        "POST dashboard/notices/mute",
        // Somebody has to be able to pay.
        "DELETE dashboard/subscription/cancel",
        "DELETE dashboard/subscription/change",
        "POST dashboard/subscription/cancel",
        "POST dashboard/subscription/change",
        "POST dashboard/subscription/order",
        "POST dashboard/subscription/portal",
        "POST dashboard/subscription/quote",
        "POST dashboard/subscription/simulation",
        "PUT dashboard/subscription/invoice-data",
        // Of the person, not of the company.
        "DELETE dashboard/personal/calendar",
        "POST dashboard/personal/calendar",
        "PUT dashboard/personal/profile",
        // Working for others costs nothing, and access can always be ended.
        "DELETE dashboard/crew/qualifications/[qualificationId]",
        "DELETE dashboard/customer-projects/[projectId]",
        "PATCH dashboard/jobs/[jobId]",
        "PATCH dashboard/submits/[id]/guests/[guestId]",
        "POST dashboard/crew/qualifications",
        "PUT dashboard/crew/availability",
        "PUT dashboard/crew/qualifications/[qualificationId]",
        "PUT dashboard/jobs/[jobId]/people",
        // Whoever worked may bill it.
        "DELETE dashboard/jobs/[jobId]/invoices/[invoiceId]",
        "POST dashboard/jobs/[jobId]/invoices",
        "POST dashboard/jobs/[jobId]/invoices/[invoiceId]/action",
        "PUT dashboard/jobs/[jobId]/invoices/[invoiceId]",
        // Saying yes to the terms, which comes before ordering.
        "POST dashboard/settings/legal",
        // Whoever leaves takes their data along.
        "POST dashboard/settings/data",
        "POST dashboard/settings/data/work",
        // Wants to be closed for good, or thinks again.
        "DELETE dashboard/settings/data/closing",
        "POST dashboard/settings/data/closing",
        // Asking SYNERGIE for help, above all when something is wrong.
        "POST dashboard/help",
        "PUT dashboard/help/[requestId]",
      ].sort()
    );
    expect(routesWith(({ args }) => args.includes("always"))).toEqual([
      // Their own account, whatever became of the company.
      "DELETE dashboard/personal/account",
      // Not letting SYNERGIE in any longer.
      "DELETE dashboard/settings/support",
      // A company of one's own, whatever became of this one.
      "GET dashboard/company-sign-up",
      // Who am I, and where can I go?
      "GET dashboard/me",
      "GET dashboard/personal/account",
      // The app: of their account, not of the company.
      "POST app/login/code",
      "POST dashboard/company-sign-up",
      "PUT app/devices",
    ]);
    // What an admin takes along at the end: only reading, asking for all of
    // it at once, wanting everything deleted, and asking SYNERGIE.
    const atTheEnd = routesWith(({ args }) => args.includes("inClosed"));
    expect(atTheEnd.filter((entry) => !entry.startsWith("GET "))).toEqual([
      "DELETE dashboard/settings/data/closing",
      "POST dashboard/help",
      "POST dashboard/settings/data",
      "POST dashboard/settings/data/closing",
      "POST dashboard/settings/data/work",
      "PUT dashboard/help/[requestId]",
    ]);
    expect(atTheEnd).toEqual(
      [
        "GET dashboard/contact-files",
        "GET dashboard/submits",
        "GET dashboard/submits/[id]",
        "GET dashboard/submits/[id]/custom-fields",
        "GET dashboard/submits/[id]/files",
        "GET dashboard/submits/[id]/handover/pdf",
        "GET dashboard/submits/[id]/handover/zip",
        "GET dashboard/submits/[id]/invoices",
        "GET dashboard/submits/[id]/invoices/[invoiceId]/export",
        "GET dashboard/submits/[id]/invoices/[invoiceId]/pdf",
        "GET dashboard/submits/[id]/invoices/accounts",
        "GET dashboard/submits/[id]/offers/[offerId]/pdf",
        "GET dashboard/submits/[id]/order-files",
        "GET dashboard/submits/[id]/papers/[paperId]/pdf",
        "GET dashboard/submits/[id]/requests",
        "GET dashboard/submits/[id]/signatures",
        "GET dashboard/submits/[id]/signatures/[signedId]/pdf",
        "GET dashboard/settings/data",
        "GET dashboard/settings/data/[exportId]/[partId]",
        "GET dashboard/settings/data/closing",
        "DELETE dashboard/settings/data/closing",
        "POST dashboard/settings/data",
        "POST dashboard/settings/data/closing",
        "POST dashboard/settings/data/work",
        "GET dashboard/help",
        "POST dashboard/help",
        "PUT dashboard/help/[requestId]",
      ].sort()
    );
  });
});

describe("somebody from SYNERGIE who was let in for help", () => {
  it("never changes who belongs to a company and where it is, nor deletes a contact", () => {
    expect(routesWith(({ args }) => args.includes("ownOnly"))).toEqual(
      [
        "DELETE dashboard/contacts/[contactId]/privacy",
        "DELETE dashboard/customer-projects/[projectId]",
        "DELETE dashboard/settings/address/domains/[id]",
        "DELETE dashboard/settings/people/[id]",
        "DELETE dashboard/settings/support",
        "PATCH dashboard/admin/users/[id]",
        "PATCH dashboard/jobs/[jobId]",
        "POST dashboard/customer-projects",
        "POST dashboard/settings/address/domains",
        "POST dashboard/settings/address/domains/[id]/check",
        "POST dashboard/settings/people",
        "POST dashboard/settings/people/[id]/invite",
        "POST dashboard/settings/support",
        "PUT dashboard/customer-projects/[projectId]",
        "PUT dashboard/settings/address",
        // How the people of the company sign in.
        "DELETE dashboard/settings/sign-in",
        "POST dashboard/settings/sign-in",
        "PUT dashboard/settings/sign-in",
        "PUT dashboard/settings/address/domains/[id]",
        "PUT dashboard/jobs/[jobId]/people",
        // An invoice in the name of the company.
        "DELETE dashboard/jobs/[jobId]/invoices/[invoiceId]",
        "POST dashboard/help",
        "POST dashboard/jobs/[jobId]/invoices",
        "POST dashboard/jobs/[jobId]/invoices/[invoiceId]/action",
        "PUT dashboard/help/[requestId]",
        "PUT dashboard/jobs/[jobId]/invoices/[invoiceId]",
        // Only the company itself agrees to the terms.
        "POST dashboard/settings/legal",
        // All of its data go to nobody else.
        "POST dashboard/settings/data",
        "POST dashboard/settings/data/work",
        // And only the company itself closes the company.
        "DELETE dashboard/settings/data/closing",
        "POST dashboard/settings/data/closing",
        // What people say to the assistant, and how long it is kept.
        "GET dashboard/submits/[id]/assistant-chats",
        "GET dashboard/submits/[id]/assistant-chats/[chatId]",
        "PUT dashboard/settings/assistant-keeping",
        "PUT dashboard/submits/[id]/assistant-keeping",
        // The secret addresses and keys for other programs.
        "DELETE dashboard/settings/processes/hooks",
        "POST dashboard/settings/processes/hooks",
      ].sort()
    );
    // Whatever else changes something there needs it as well.
    expect(
      routesWith(
        ({ route, method, args }) =>
          /^dashboard\/settings\/(address|people|support)/.test(route) &&
          method !== "GET" &&
          !args.includes("ownOnly")
      )
    ).toEqual([]);
  });

  it("limit what is expensive: papers, packed files, reading files, Claude", () => {
    const expensive = all.filter(
      ({ route, method }) =>
        /\/(pdf|zip|import|export|draft|reminder|send)$/.test(route) &&
        // Only shows what is there already.
        !(method === "GET" && /\/(import|draft)$/.test(route))
    );
    expect(expensive.length).toBeGreaterThan(15);
    const unlimited = expensive
      .filter(({ args }) => !/\bcosts: "\w+"/.test(args))
      .map(({ route, method }) => `${method} ${route}`);
    // Only the operator itself, once a month.
    expect(unlimited).toEqual(["GET dashboard/operator/revenue/export"]);
  });
});

describe("pages", () => {
  it("read the database only for the company of the address", () => {
    const usesDatabase = (file: string) =>
      file.startsWith(join(BACKEND, "db/")) ||
      file === join(BACKEND, "platform/companyContext.ts");
    const pages = files.filter(
      (file) =>
        /^(page|layout|template|loading|error|not-found|default|sitemap|robots|manifest|icon|opengraph-image)\.tsx?$/.test(
          basename(file)
        ) && !/^\s*["']use client["']/.test(codeOf(file))
    );
    expect(pages.length).toBeGreaterThan(50);
    const reading = pages.filter((page) => pathTo(page, usesDatabase));
    expect(reading.map(short).sort()).toEqual(
      [
        "apps/frontend/src/app/[locale]/(landing-page)/bedingungen/[art]/page.tsx",
        "apps/frontend/src/app/[locale]/(landing-page)/contact-us-funnel/page.tsx",
        "apps/frontend/src/app/[locale]/(landing-page)/datenschutz/page.tsx",
        "apps/frontend/src/app/[locale]/(landing-page)/energieberater/page.tsx",
        "apps/frontend/src/app/[locale]/(landing-page)/funnel/photovoltaik/page.tsx",
        "apps/frontend/src/app/[locale]/(landing-page)/preise/page.tsx",
        "apps/frontend/src/app/[locale]/(landing-page)/pv-konfigurator/page.tsx",
        "apps/frontend/src/app/[locale]/app-anmeldung/page.tsx",
        ...FORM_PAGES,
      ].sort()
    );
    for (const page of reading) {
      const isForm = FORM_PAGES.includes(short(page));
      if (!isForm) {
        expect(codeOf(page), short(page)).toMatch(/\bpublicPage\(/);
      }
    }
    // Pages of questionnaires: from the company in their address.
    expect(codeOf(join(APP, "lib/publicForms/ownFormPage.ts"))).toMatch(
      /loadFormPage = \([^)]*\)[^=]*=>\s*formPage\(company,/
    );
  });

  it("no code runs on the server without a route or page", () => {
    // Server actions would need a wrapper of their own.
    const actions = [...sourcesIn(APP)].filter((file) =>
      /^\s*["']use server["']/m.test(codeOf(file))
    );
    expect(actions.map(short)).toEqual([]);
  });
});
