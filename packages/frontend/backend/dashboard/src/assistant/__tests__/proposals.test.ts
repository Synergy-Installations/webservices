import { describe, expect, it } from "vitest";
import { KEPT_SWITCHES, touchesKeptSwitch } from "../keptSwitches";
import {
  isAllowedAction,
  PROPOSAL_ROUTES,
  proposalAction,
  type ProposalRoute,
  weightOf,
} from "../proposalRoutes";
import type { ProposalRouteEntry } from "../proposalWeight";
import {
  applyEdits,
  asksTwice,
  isAllowedDraft,
  type ProposalDraft,
  readDecision,
  shownValue,
  statesBefore,
} from "../proposals";

const ID = "0123456789abcdef01234567";
const FILE = { filePath: "submits/x/plan.pdf", fileName: "scan.pdf" };

describe("proposalAction", () => {
  it("builds the call from the list", () => {
    expect(
      proposalAction(
        "chatMessage",
        { submitId: ID, chatId: ID },
        { message: "Hallo" }
      )
    ).toEqual({
      method: "POST",
      path: `/api/dashboard/submits/${ID}/chats/${ID}/messages`,
      body: { message: "Hallo" },
    });
  });

  it.each(["../offers", "a/b", "", "x?y", "%2e%2e", undefined])(
    "refuses %j as an id",
    (submitId) => {
      expect(() =>
        proposalAction("workTime", { submitId: submitId as string }, {})
      ).toThrow("submitId");
    }
  );

  it("refuses fields that are not on the list", () => {
    expect(() =>
      proposalAction("currentStep", { submitId: ID }, {
        currentStepId: ID,
        members: [],
      } as object)
    ).toThrow("not allowed");
  });
});

type Entry = { route: ProposalRoute } & ProposalRouteEntry;
const ENTRIES: Entry[] = (
  Object.entries(PROPOSAL_ROUTES) as [ProposalRoute, ProposalRouteEntry][]
).map(([route, entry]) => ({ route, ...entry }));
/** What weighs more than an entry. The rest is one like any other. */
const ONE_CLICK: readonly ProposalRoute[] = [
  // Released, or sent to somebody.
  "invoiceRelease",
  "invoiceSend",
  "invoiceReminder",
  "incomingInvoice",
  "offerRelease",
  "offerOut",
  "paperRelease",
  "handoverRelease",
  "projectClosing",
  "stepShown",
  "chatShown",
  "folderShown",
  "guestOffer",
  "guestAnswer",
  "jobAnswer",
  "jobInvoiceSend",
  "requestsAsk",
  "requestOut",
  "requestsRemind",
  "processStart",
  "processGoOn",
  "processCard",
  "formPublish",
  "formRetire",
  "personInviteAgain",
  "memberInviteAgain",
  "signedSend",
  "helpAsk",
  "helpAnswer",
  "operatorHelp",
  // Counts for everybody in the company.
  "contactsTogether",
  "pvChange",
  "setup_menu",
  "setup_services",
  "setup_customFields",
  "setup_texts",
  "setup_tour",
  "setup_automations",
  "setup_processes",
  "setup_assistant",
  "setup_forms",
  "setup_notices",
  "feature",
  "company",
  "montageSettings",
  "templateStandard",
  "templateChange",
  "teamNew",
  "teamChange",
  "planChange",
  // Nothing goes earlier than before.
  "keepingLonger",
  "submitKeepingLonger",
  // Changes no right.
  "accessRefuse",
  // Can be taken back as a whole.
  "importApply",
  "importRead",
];
/** Changes rights, or cannot be taken back; and every `remove_…`. */
const TWO_CLICKS: readonly ProposalRoute[] = [
  "keepingShorter",
  "submitKeepingShorter",
  "invoiceCancel",
  "processEnd",
  "processUndo",
  "processStop",
  "guestEnd",
  "jobEnd",
  "jobPeople",
  "setup_roles",
  "settingsBack",
  "personInvite",
  "personRights",
  "personRemove",
  "memberInvite",
  "members",
  "accessGrant",
  "importUndo",
];
const isRemoval = ({ route }: Entry) => route.startsWith("remove_");

/** A call as one of our tools would make it. */
const callOf = ({ route, path, fields, fixed }: Entry, value?: unknown) =>
  proposalAction(
    route,
    Object.fromEntries(
      Array.from(path.matchAll(/\[(\w+)\]/g), ([, name]) => [name, ID])
    ) as never,
    Object.fromEntries(
      fields.map((field) => [field, fixed?.[field]?.[0] ?? value ?? "x"])
    )
  );

describe("the fixed list", () => {
  it("says for every call how much it weighs", () => {
    const routesOf = (weight?: string) =>
      ENTRIES.filter((entry) => entry.weight === weight).map(
        ({ route }) => route
      );
    expect(routesOf("one").sort()).toEqual([...ONE_CLICK].sort());
    expect(
      ENTRIES.filter((entry) => entry.weight === "two" && !isRemoval(entry))
        .map(({ route }) => route)
        .sort()
    ).toEqual([...TWO_CLICKS].sort());
  });

  it("deletes nothing without asking a second time", () => {
    for (const entry of ENTRIES) {
      if (entry.method === "DELETE" || isRemoval(entry)) {
        expect([entry.route, entry.weight, entry.fields]).toEqual([
          entry.route,
          "two",
          [],
        ]);
      }
      // A part that goes away is no field of another call.
      expect(entry.fields).not.toContain("removeAssets");
      expect(entry.fields).not.toContain("removePhoto");
    }
  });

  it.each(ENTRIES.map((entry) => [entry.route, entry] as const))(
    "%s weighs as much as it says, whatever its call looks like",
    (_route, entry) => {
      const action = callOf(entry);
      expect(weightOf(action)).toBe(entry.weight ?? null);
      expect(asksTwice({ action })).toBe(entry.weight === "two");
    }
  );

  it("takes only the named words where a call can do several things", () => {
    for (const { route, fields } of ENTRIES) {
      for (const field of ["action", "decision", "visibility"]) {
        if (!fields.includes(field)) continue;
        const { fixed } = PROPOSAL_ROUTES[route] as ProposalRouteEntry;
        expect([route, fixed?.[field]?.length]).not.toEqual([route, undefined]);
      }
    }
    for (const action of ["accept", "decline"]) {
      // Nobody accepts an offer for the customer.
      expect(
        isAllowedAction({
          method: "POST",
          path: `/api/dashboard/submits/${ID}/offers/${ID}/action`,
          body: { action },
        })
      ).toBe(false);
    }
  });

  it("does not weigh less because a field is missing", () => {
    // Without its word a call is none of the list, or an entry like any other
    // that changes nothing of what is protected.
    expect(
      isAllowedAction({
        method: "POST",
        path: `/api/dashboard/access-requests/${ID}`,
        body: {},
      })
    ).toBe(false);
    expect(
      isAllowedAction({
        method: "PATCH",
        path: `/api/dashboard/submits/${ID}/guests/${ID}`,
        body: { text: "Hallo" },
      })
    ).toBe(false);
  });

  it("never invites a customer beside something else, and leaves the address", () => {
    for (const { route, fields } of ENTRIES) {
      expect([route, fields.includes("inviteCustomer")]).toEqual([
        route,
        false,
      ]);
    }
    // Who sees an existing Anfrage hangs on its e-mail address.
    expect(PROPOSAL_ROUTES.submitDetails.fields).not.toContain("email");
  });

  it("knows no bank data and no UID", () => {
    for (const { route, fields } of ENTRIES) {
      expect([
        route,
        fields.filter((field) =>
          /iban|bic|bank|uid|vat|card|account/i.test(field)
        ),
      ]).toEqual([route, []]);
    }
  });

  it.each([
    // Means of payment, and what leads there.
    ["POST", "subscription/order"],
    ["POST", "subscription/portal"],
    ["POST", "subscription/cancel"],
    ["PUT", "subscription/invoice-data"],
    ["POST", "subscription/simulation"],
    // Access for help, closing a company, signing in.
    ["POST", "settings/support"],
    ["PUT", "settings/support"],
    ["DELETE", "settings/support"],
    ["POST", "settings/data/closing"],
    ["POST", "settings/data/export"],
    ["PUT", "settings/sign-in"],
    ["PUT", "settings/address"],
    ["PUT", "settings/look"],
    ["PUT", "settings/legal"],
    ["PUT", "settings/company"],
    // Of the operator.
    ["PUT", "settings/setup/standards"],
    ["PUT", "settings/setup/starter"],
    ["POST", "operator/companies"],
    ["DELETE", `operator/companies/${ID}`],
    ["PATCH", `operator/companies/${ID}`],
    ["PUT", "operator/plans"],
    ["PATCH", `operator/subscriptions/${ID}`],
    // In the name of the customer, and of the person's own account.
    ["POST", `submits/${ID}/offers/${ID}/answer`],
    ["POST", `submits/${ID}/signatures/sign`],
    ["DELETE", "personal/account"],
    // Out of the path.
    ["POST", `submits/${ID}/steps/${ID}/tasks/../../../offers`],
    ["POST", `submits/${ID}/work-times?x=1`],
  ])("knows no %s %s", (method, path) => {
    expect(
      isAllowedAction({
        method: method as "POST",
        path: `/api/dashboard/${path}`,
        body: {},
      })
    ).toBe(false);
  });

  it("switches no protection off, whichever tool asks", () => {
    const action = (features: object) =>
      proposalAction("feature", {}, { group: "x", features });
    const meaning = { what: "Aus.", who: "Alle.", undo: "Jederzeit." };
    const draft = (features: object): ProposalDraft => ({
      title: "Funktion",
      lines: [],
      meaning,
      action: action(features),
    });
    expect(isAllowedDraft(draft({ tasks: { on: false } }))).toBe(true);
    expect(KEPT_SWITCHES.length).toBeGreaterThan(5);
    for (const key of KEPT_SWITCHES) {
      expect([
        key,
        touchesKeptSwitch(action({ tasks: { on: true }, [key]: {} })),
      ]).toEqual([key, true]);
    }
    expect(KEPT_SWITCHES).toEqual(
      expect.arrayContaining(["settingsHistory", "singleSignOn", "appSignIn"])
    );
    // Without a list of switches nobody knows what it would do.
    expect(touchesKeptSwitch(proposalAction("feature", {}, {}))).toBe(true);
  });

  it("wants three sentences from whatever weighs something", () => {
    const action = proposalAction("remove_submit", { submitId: ID });
    const draft = { title: "Löschen", lines: [], action };
    const meaning = { what: "Weg.", who: "Alle.", undo: "Nein." };
    expect(isAllowedDraft(draft)).toBe(false);
    expect(
      isAllowedDraft({ ...draft, meaning: { ...meaning, undo: " " } })
    ).toBe(false);
    expect(isAllowedDraft({ ...draft, meaning })).toBe(true);
  });

  it("is not fooled by another host", () => {
    const path = `submits/${ID}/work-times`;
    for (const start of ["https://example.com/api/dashboard/", "//", ""]) {
      expect(
        isAllowedAction({ method: "POST", path: start + path, body: {} })
      ).toBe(false);
    }
  });
});

describe("applyEdits", () => {
  const message: ProposalDraft = {
    title: "Nachricht schreiben",
    lines: [
      { label: "An", value: "Anna Muster" },
      {
        label: "Text",
        value: "Hallo",
        edit: { field: "message", type: "longText", maxLength: 20 },
      },
    ],
    action: proposalAction(
      "chatMessage",
      { submitId: ID, chatId: ID },
      { message: "Hallo" }
    ),
  };
  const file: ProposalDraft = {
    title: "Datei einsortieren",
    lines: [
      {
        label: "Name",
        value: "scan.pdf",
        edit: { field: "asset.fileName", type: "text" },
      },
      {
        label: "Ort",
        value: "folder",
        edit: {
          field: "place",
          type: "choice",
          options: [
            { value: "folder", label: "Dokumente" },
            {
              value: "other",
              label: "Pläne",
              action: proposalAction(
                "folderFile",
                { submitId: ID, vaultId: "f".repeat(24) },
                { asset: FILE }
              ),
            },
          ],
        },
      },
    ],
    action: proposalAction(
      "folderFile",
      { submitId: ID, vaultId: ID },
      { asset: FILE }
    ),
  };

  it("puts the changed text into card and call", () => {
    const edited = applyEdits(message, { message: " Guten Tag " });
    expect(edited).toMatchObject({
      lines: [{ value: "Anna Muster" }, { value: "Guten Tag" }],
      action: { body: { message: "Guten Tag" } },
    });
    // The card itself stays as it was.
    expect(message.action.body.message).toBe("Hallo");
  });

  it("changes nothing that is not editable", () => {
    expect(
      applyEdits(message, { An: "Eva", members: "x", __proto__: "y" } as any)
    ).toMatchObject({ action: message.action });
  });

  it("takes the call of the chosen place, with the changed name", () => {
    const edited = applyEdits(file, {
      place: "other",
      "asset.fileName": "Dachplan.pdf",
    });
    expect(edited).toMatchObject({
      action: {
        path: expect.stringContaining("f".repeat(24)),
        body: { asset: { ...FILE, fileName: "Dachplan.pdf" } },
      },
    });
    expect("lines" in edited && shownValue(edited.lines[1])).toBe("Pläne");
  });

  it("finds the name where the chosen call has it", () => {
    const place = (list: string) =>
      proposalAction(
        "stepFiles",
        { submitId: ID, stepId: ID },
        { [list]: [{ ...FILE }] }
      );
    const step: ProposalDraft = {
      title: "Datei einsortieren",
      lines: [
        {
          label: "Name",
          value: "scan.pdf",
          edit: {
            field: "asset.fileName",
            type: "text",
            orField: ["addAssets.1.fileName", "addAssets.0.fileName"],
          },
        },
      ],
      action: place("addAssets"),
    };
    expect(applyEdits(step, { "asset.fileName": "Plan.pdf" })).toMatchObject({
      action: { body: { addAssets: [{ ...FILE, fileName: "Plan.pdf" }] } },
    });
    expect(step.action.body).toEqual({ addAssets: [FILE] });
  });

  it.each([
    [message, { message: " " }, "ausfüllen"],
    [message, { message: "x".repeat(21) }, "höchstens 20"],
    [file, { place: "trash" }, "aus der Liste"],
  ])("explains what does not fit", (draft, values, expected) => {
    expect(applyEdits(draft, values as Record<string, string>)).toEqual({
      error: expect.stringContaining(expected),
    });
  });

  it("checks the calls behind a choice too", () => {
    expect(isAllowedDraft(file)).toBe(true);
    const bad = JSON.parse(JSON.stringify(file)) as ProposalDraft;
    bad.lines[1].edit!.options![1].action!.path = "/api/dashboard/settings";
    expect(isAllowedDraft(bad)).toBe(false);
  });
});

describe("decisions", () => {
  it("run once and end for good", () => {
    expect(statesBefore("running")).toEqual(["open", "failed"]);
    expect(statesBefore("done")).toEqual(["running"]);
    expect(statesBefore("rejected")).toEqual(["open", "failed"]);
    // Nobody can ask for that: the server says so instead of „running“.
    expect(statesBefore("practised")).toEqual([]);
  });

  it("are read strictly", () => {
    expect(readDecision({ id: "v1", to: "open" })).toBeNull();
    expect(readDecision(null)).toBeNull();
    // Whether it is only an exercise, the server knows.
    expect(readDecision({ id: "v1", to: "practised" })).toBeNull();
    expect(
      readDecision({ id: "v1", to: "running", values: { a: "b", c: 1 } })
    ).toEqual({ id: "v1", to: "running", values: { a: "b" } });
    expect(
      readDecision({ id: "v1", to: "failed", reason: "x".repeat(900) })?.reason
    ).toHaveLength(300);
  });
});
