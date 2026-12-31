import { describe, expect, it } from "vitest";
import {
  isAllowedAction,
  PROPOSAL_ROUTES,
  proposalAction,
} from "../proposalRoutes";
import {
  applyEdits,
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

describe("the fixed list", () => {
  it("has no way to rights, money or the customer's eyes", () => {
    Object.values(PROPOSAL_ROUTES).forEach(({ method, path, fields }) => {
      expect(["POST", "PUT", "PATCH"]).toContain(method);
      expect(path).not.toMatch(
        /settings|members|invitations|access-request|admin|users|invoices|action|answer|closing|partners|articles|release|webhook/
      );
      // Offers only as a draft.
      if (/offers/.test(path)) expect(path).toMatch(/\/draft$/);
      for (const field of [
        "members",
        "visibility",
        "action",
        "release",
        "inviteCustomer",
        "removeAssets",
        "removePhoto",
      ]) {
        expect(fields).not.toContain(field);
      }
    });
    // Who sees an existing Anfrage hangs on its e-mail address.
    expect(PROPOSAL_ROUTES.submitDetails.fields).not.toContain("email");
  });

  it.each([
    ["POST", `submits/${ID}/offers/${ID}/action`],
    ["PATCH", `submits/${ID}/handover`],
    ["PATCH", `submits/${ID}/papers/${ID}`],
    ["POST", `submits/${ID}/invoices`],
    ["PUT", "settings/features"],
    ["DELETE", `submits/${ID}/steps/${ID}`],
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
  });

  it("are read strictly", () => {
    expect(readDecision({ id: "v1", to: "open" })).toBeNull();
    expect(readDecision(null)).toBeNull();
    expect(
      readDecision({ id: "v1", to: "running", values: { a: "b", c: 1 } })
    ).toEqual({ id: "v1", to: "running", values: { a: "b" } });
    expect(
      readDecision({ id: "v1", to: "failed", reason: "x".repeat(900) })?.reason
    ).toHaveLength(300);
  });
});
