import { join } from "node:path";
import { NextRequest } from "next/server";
import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import {
  DatenschutzPage,
  UPLOAD_SENTENCES,
} from "@com.synergy/frontend-ui/DatenschutzPage";
import { UPLOAD_HINTS } from "@com.synergy/frontend-ui/DefaultFunnel";
import { funnelReducer } from "../../../../../../packages/frontend/ui/src/shared/funnel/state/funnelReducer";
import type { StorageEntry } from "@com.synergy/frontend-backend-dashboard/storage/funnelUploadRetention";
import {
  SAFE_NOTICE,
  type ShownNotice,
  UPLOAD_NOTICES,
} from "@com.synergy/frontend-backend-dashboard/storage/uploadNotice";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import FeatureSettings from "../../../../../../packages/frontend/backend/dashboard/src/db/models/featureSettings";
import { APP, codeOf, sourcesIn } from "../../__tests__/sources";
import { publicPage } from "../../company";
import { createWorld, HOLZ, type World } from "./dailyWorld";

/**
 * „Dateien aus dem Fragebogen behalten“: what the page says, what is kept
 * and what the night takes away, on the real pages and routes.
 */
const { host } = vi.hoisted(() => ({ host: { name: "synergie.cc" } }));
vi.mock("next/headers", () => ({
  headers: () => new Headers({ host: host.name }),
}));
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 30_000 });

const SITE = "synergie.cc";
const HOLZ_SITE = "holz.synergie.cc";
const KEEP = { keepQuestionnaireFiles: true } as const;
const DAY = 24 * 60 * 60 * 1000;
const SESSION = "files-ab1c2-upload-de3f4";

let world: World;
let store: typeof import("@com.synergy/frontend-backend-dashboard/storage/uploadNoticeStore");
beforeAll(async () => {
  world = await createWorld();
  store =
    await import("@com.synergy/frontend-backend-dashboard/storage/uploadNoticeStore");
}, 60_000);
beforeEach(async () => {
  vi.stubEnv("UPLOAD_TOKEN_SECRET", "test");
  host.name = SITE;
  await world.reset();
  await world.setSwitches({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** What the page of a company hands to the questionnaire. */
const openPage = (company = "synergie", now?: number): Promise<ShownNotice> =>
  world.in(company, () => store.noticeForPage(now));

const pathIn = (company: string, name = "Plan.pdf", session = SESSION) =>
  `funnel-uploads/${company === "synergie" ? "" : `firma/${company}/`}${session}/${name}`;

/** The questionnaire as the browser sends it. */
const filled = (
  shown: ShownNotice | null,
  paths: string[],
  { consents = { ai_transfer: true, third_party_data: true } } = {}
) => ({
  files: {
    form: {
      upload: {
        selected: {
          selectedFiles: paths.map((path) => ({
            name: "Plan.pdf",
            uid: path,
            downloadUrl: `/${path}`,
          })),
        },
      },
    },
  },
  ...(shown && {
    __legalConsent: {
      consent_version: "2026-06-03",
      upload_notice: shown.notice,
      upload_notice_proof: shown.proof,
      consents,
    },
  }),
});

const send = async (data: unknown, site = SITE, more: object = {}) => {
  const { POST } =
    await import("../../../app/[locale]/api/dashboard/submits/route");
  const response = await POST(
    new NextRequest(`https://${site}/at-AT/api/dashboard/submits`, {
      method: "POST",
      headers: { host: site },
      body: JSON.stringify({ data, emailAddress: "neu@example.com", ...more }),
    }),
    { params: { locale: "at-AT" } }
  );
  expect(response.status).toBe(201);
  return world.get("Submit", (await response.json()).data._id)!;
};

const night = async (
  paths: string[],
  {
    mode = "on",
    touched = "2026-01-01T10:00:00.000",
  }: { mode?: "on" | "dry-run"; touched?: string } = {}
) => {
  const { cleanupAllCompanies } =
    await import("@com.synergy/frontend-backend-dashboard/storage/funnelUploadRun");
  const files = new Set(paths);
  const storage = {
    list: async (folder: string): Promise<StorageEntry[]> => {
      const names = new Map<string, boolean>();
      for (const path of Array.from(files)) {
        if (!path.startsWith(folder)) continue;
        const [name, ...rest] = path.slice(folder.length).split("/");
        names.set(name, rest.length > 0);
      }
      return Array.from(names, ([ObjectName, IsDirectory]) => ({
        ObjectName,
        IsDirectory,
        DateCreated: touched,
      }));
    },
    remove: async (path: string) => {
      for (const file of Array.from(files)) {
        if (path.endsWith("/") ? file.startsWith(path) : file === path) {
          files.delete(file);
        }
      }
    },
  };
  let problem: unknown = null;
  const runs = await cleanupAllCompanies({
    storage,
    mode,
    now: new Date(),
    days: 30,
  }).catch((error) => {
    problem = error;
    return [];
  });
  return { left: Array.from(files), runs, problem };
};

describe("which files of a new Anfrage are kept", () => {
  const own = pathIn("synergie");

  // Notice on the page, switch when it is sent, sent at all.
  it.each([
    { shown: "new", on: true, sent: true, stays: true },
    { shown: "new", on: true, sent: false, stays: false },
    { shown: "new", on: false, sent: true, stays: false },
    { shown: "new", on: false, sent: false, stays: false },
    { shown: "old", on: true, sent: true, stays: false },
    { shown: "old", on: true, sent: false, stays: false },
    { shown: "old", on: false, sent: true, stays: false },
    { shown: "old", on: false, sent: false, stays: false },
  ])(
    "$shown notice, switch on: $on, sent: $sent → stays: $stays",
    async ({ shown, on, sent, stays }) => {
      await world.setSwitches(shown === "new" ? KEEP : {});
      const page = await openPage();
      expect(page.notice).toBe(shown === "new" ? "project" : "30-days");
      await world.setSwitches(on ? KEEP : {});
      if (sent) {
        const submit = await send(filled(page, [own]));
        expect(submit.keptUploads).toEqual(stays ? [own] : undefined);
      }
      expect((await night([own])).left).toEqual(stays ? [own] : []);
    }
  );

  it("does not believe the browser", async () => {
    const old = await openPage();
    await world.setSwitches(KEEP);
    const real = await openPage();
    const [, time, signature] = old.proof.split(".");
    for (const [what, proof] of Object.entries({
      none: "",
      "made up": "project.1.abc",
      "other word, same signature": `project.${time}.${signature}`,
      "other time": real.proof.replace(/\.\d+\./, `.${Date.now() + 1}.`),
      "of another company": (await openPage(HOLZ, Date.now())).proof,
      "far too long": `${real.proof}${"a".repeat(300)}`,
    })) {
      const sent = filled({ notice: "project", proof }, [own]);
      expect((await send(sent)).keptUploads, what).toBeUndefined();
    }
    // Nor what it writes next to the answers.
    const direct = { keptUploads: [own] };
    expect((await send(filled(old, [own]), SITE, direct)).keptUploads).toBe(
      undefined
    );
    expect((await send(filled(real, [own]))).keptUploads).toEqual([own]);
  });

  it("needs the consent that goes with the notice", async () => {
    await world.setSwitches(KEEP);
    const page = await openPage();
    for (const data of [
      filled(null, [own]),
      filled(page, [own], {
        consents: { ai_transfer: true, third_party_data: false },
      }),
      filled({ ...page, notice: "30-days" }, [own]),
    ]) {
      expect((await send(data)).keptUploads).toBeUndefined();
    }
  });

  it("counts a page that was left open for less than the files live", async () => {
    await world.setSwitches(KEEP);
    const opened = (days: number) =>
      openPage("synergie", Date.now() - days * DAY);
    expect(
      (await send(filled(await opened(28), [own]))).keptUploads
    ).toHaveLength(1);
    expect(
      (await send(filled(await opened(30), [own]))).keptUploads
    ).toBeUndefined();
  });

  it("keeps only what was uploaded there for the same company", async () => {
    await world.setSwitches(KEEP);
    const submit = await send(
      filled(await openPage(), [
        own,
        own,
        pathIn(HOLZ),
        pathIn("synergie", "x.pdf", "kurz"),
        "funnel-uploads/Plan.pdf",
        "user-upload/funnel/abc/synergy-upload-1a-Dach.jpg",
      ])
    );
    expect(submit.keptUploads).toEqual([own]);
  });

  it("cannot be changed later", async () => {
    await world.setSwitches(KEEP);
    const submit = await send(filled(await openPage(), [own]));
    const answer = await world.call(
      "olga",
      await import("../../../app/[locale]/api/dashboard/submits/[id]/route"),
      { id: String(submit._id) },
      { method: "PUT", body: { title: "Dach", keptUploads: [] } }
    );
    expect(answer.status).toBe(200);
    expect(world.get("Submit", String(submit._id))).toMatchObject({
      title: "Dach",
      keptUploads: [own],
    });
  });
});

describe("the night", () => {
  it("asks for the list by name; nobody else gets it", () => {
    const asked = (fields?: string) => {
      const query = Submit.find({}, fields) as any;
      query._applyPaths();
      return query._fields;
    };
    expect(asked("keptUploads")).toEqual({ keptUploads: 1 });
    expect(asked("data keptUploads")).toEqual({ data: 1, keptUploads: 1 });
    expect(asked()).toEqual({ keptUploads: 0 });
  });

  it("keeps what was promised, also after the switch is off again", async () => {
    await world.setSwitches(KEEP);
    const [early, late] = [pathIn("synergie", "a.pdf"), pathIn("synergie")];
    await send(filled(await openPage(), [early]));
    await world.setSwitches({});
    await send(filled(await openPage(), [late]));
    const { left, runs } = await night([early, late]);
    expect(left).toEqual([early]);
    expect(runs[0]).toMatchObject({ companyId: "synergie", kept: 1, files: 1 });
  });

  it("counts in dry-run what would stay and what would go", async () => {
    await world.setSwitches(KEEP);
    const [kept, never] = [pathIn("synergie"), pathIn("synergie", "b.pdf")];
    await send(filled(await openPage(), [kept]));
    const { left, runs } = await night([kept, never], { mode: "dry-run" });
    expect(left).toEqual([kept, never]);
    expect(runs[0]).toMatchObject({ kept: 1, files: 1 });
  });

  it("each company has its own switch, notice and files", async () => {
    await world.setSwitches(KEEP, HOLZ);
    expect((await openPage()).notice).toBe("30-days");
    const theirs = await openPage(HOLZ);
    expect(theirs.notice).toBe("project");
    // The same page for the other company: neither its files nor its word.
    await send(filled(theirs, [pathIn("synergie"), pathIn(HOLZ)]));
    const submit = await send(
      filled(theirs, [pathIn("synergie"), pathIn(HOLZ)]),
      HOLZ_SITE
    );
    expect(submit.tenantId).toBe(HOLZ);
    expect(submit.keptUploads).toEqual([pathIn(HOLZ)]);
    const { left, runs } = await night([pathIn("synergie"), pathIn(HOLZ)]);
    expect(left).toEqual([pathIn(HOLZ)]);
    expect(runs.map(({ companyId, kept }) => [companyId, kept])).toEqual([
      ["synergie", 0],
      [HOLZ, 1],
    ]);
  });

  it("holds the promise for a closed company, too", async () => {
    await world.setSwitches(KEEP, HOLZ);
    await send(filled(await openPage(HOLZ), [pathIn(HOLZ)]), HOLZ_SITE);
    world.get("Company", HOLZ)!.state = "closed";
    expect((await night([pathIn(HOLZ)])).left).toEqual([pathIn(HOLZ)]);
  });

  it("deletes nothing at all if the database does not say what stays", async () => {
    await world.setSwitches(KEEP);
    const own = pathIn("synergie");
    await send(filled(await openPage(), [own]));
    const files = [own, pathIn("synergie", "b.pdf"), pathIn(HOLZ)];
    const real = Submit.find;
    let asked = 0;
    // The first company is read, the second is not.
    const find = vi.spyOn(Submit, "find").mockImplementation(((
      ...args: Parameters<typeof real>
    ) => {
      asked += 1;
      if (asked === 2) throw new Error("no connection");
      return real.apply(Submit, args);
    }) as never);
    const { left, problem, runs } = await night(files);
    find.mockRestore();
    expect(String(problem)).toContain(HOLZ);
    expect(runs).toEqual([]);
    expect(left).toEqual(files);
  });

  it("takes them once the Anfrage is deleted", async () => {
    await world.setSwitches(KEEP);
    const own = pathIn("synergie");
    const taken = pathIn("synergie", "Raus.pdf");
    const submit = await send(filled(await openPage(), [own, taken]));
    // Somebody took one out of the answers: it was kept all the same.
    submit.data = filled(null, [own]);
    const removal =
      await import("../../../app/[locale]/api/dashboard/submits/[id]/route");
    const answer = await world.call(
      "olga",
      removal,
      { id: String(submit._id) },
      { method: "DELETE" }
    );
    expect(answer.status).toBe(200);
    expect(
      world
        .list("FileRemoval")
        .map(({ filePath }) => filePath)
        .filter((path) => path.startsWith("funnel-uploads/"))
        .sort()
    ).toEqual([own, taken].sort());
    const { removeWaitingFiles } =
      await import("@com.synergy/frontend-backend-dashboard/storage/fileRemoval");
    const gone: string[] = [];
    await world.in("synergie", () =>
      removeWaitingFiles({
        list: async () => [],
        remove: async (path) => void gone.push(path),
      })
    );
    expect(gone.filter((path) => path.startsWith("funnel")).sort()).toEqual(
      [own, taken].sort()
    );
    // And if that did not work, the clean-up does not hold them any longer.
    expect((await night([own, taken])).left).toEqual([]);
  });

  it("does not take a file another Anfrage was promised", async () => {
    await world.setSwitches(KEEP);
    const own = pathIn("synergie");
    const submit = await send(filled(await openPage(), [own]));
    submit.data = {};
    world.put("FileRemoval", { filePath: own, askedAt: new Date() });
    const { removeWaitingFiles } =
      await import("@com.synergy/frontend-backend-dashboard/storage/fileRemoval");
    const remove = vi.fn();
    await world.in("synergie", () =>
      removeWaitingFiles({ list: async () => [], remove })
    );
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("what the pages say", () => {
  const PAGES = join(APP, "app/[locale]/(landing-page)");

  it.each(["contact-us-funnel", "funnel/photovoltaik", "datenschutz"])(
    "%s asks for every visit",
    (page) => {
      const code = codeOf(join(PAGES, page, "page.tsx"));
      expect(code).toContain("await publicPage(noticeForPage)");
      expect(code).toContain('export const dynamic = "force-dynamic"');
      expect(code).toMatch(/uploadNotice=\{(uploadNotice|notice)\}/);
    }
  );

  it("no other page opens the questionnaire", () => {
    const pages = Array.from(sourcesIn(join(APP, "app"))).filter((file) =>
      codeOf(file).includes("<Funnel ")
    );
    expect(pages.map((file) => file.slice(PAGES.length + 1)).sort()).toEqual([
      "contact-us-funnel/page.tsx",
      "funnel/photovoltaik/page.tsx",
    ]);
  });

  it("say what counts now, for the company of the address", async () => {
    const shown = async () => (await publicPage(store.noticeForPage)).notice;
    expect(await shown()).toBe("30-days");
    await world.setSwitches(KEEP);
    expect(await shown()).toBe("project");
    host.name = HOLZ_SITE;
    expect(await shown()).toBe("30-days");
    await world.setSwitches(KEEP, HOLZ);
    await world.setSwitches({});
    expect(await shown()).toBe("project");
    host.name = SITE;
    expect(await shown()).toBe("30-days");
  });

  it("fall back to what is true in any case", async () => {
    await world.setSwitches(KEEP);
    vi.stubEnv("UPLOAD_TOKEN_SECRET", "");
    expect(await openPage()).toEqual(SAFE_NOTICE);
    vi.stubEnv("UPLOAD_TOKEN_SECRET", "test");
    vi.spyOn(FeatureSettings, "findById").mockImplementationOnce(() => {
      throw new Error("no connection");
    });
    expect(await openPage()).toEqual(SAFE_NOTICE);
    expect((await openPage()).notice).toBe("project");
  });

  it("the privacy page has one sentence per notice, in both files", () => {
    const html = (notice: (typeof UPLOAD_NOTICES)[number], messages: unknown) =>
      renderToStaticMarkup(
        createElement(
          NextIntlClientProvider,
          {
            locale: "at-AT",
            timeZone: "Europe/Vienna",
            messages: messages as AbstractIntlMessages,
          } as never,
          createElement(DatenschutzPage, {
            uploadNotice: notice,
          }) as ReactElement
        )
      );
    for (const messages of [german, english]) {
      const { variants, sections } = messages.LandingPage.Legal.Datenschutz;
      const always = sections.section08.blocks.block21.items.item01;
      expect(always).toContain("maximal 30 Tage");
      expect(html("30-days", messages)).toContain(always);
      expect(html("30-days", messages)).not.toContain(variants.uploadsKept);
      expect(html("project", messages)).toContain(variants.uploadsKept);
      expect(html("project", messages)).not.toContain(always);
    }
    expect(Object.keys(UPLOAD_SENTENCES)).toEqual([...UPLOAD_NOTICES]);
  });

  it("the consent remembers which notice was shown", () => {
    expect(UPLOAD_HINTS["30-days"]).toContain("nach spätestens 30 Tagen");
    expect(UPLOAD_HINTS.project).toContain("solange Ihre Anfrage");
    const agree = (state: any, uploadNotice?: ShownNotice) =>
      funnelReducer(state, {
        type: "SET_LEGAL_CONSENT",
        consentKey: "ai_transfer",
        checked: true,
        changedAt: "2027-01-01T10:00:00.000Z",
        consentVersion: "1",
        textHash: "hash",
        policyVersions: {},
        uploadNotice,
      });
    const agreed = agree({}, { notice: "project", proof: "p" });
    expect(agreed.__legalConsent).toMatchObject({
      upload_notice: "project",
      upload_notice_proof: "p",
      consents: { ai_transfer: true },
    });
    // Reading it again in the dashboard does not change that.
    expect(agree(agreed).__legalConsent).toMatchObject({
      upload_notice: "project",
      upload_notice_proof: "p",
    });
  });
});
