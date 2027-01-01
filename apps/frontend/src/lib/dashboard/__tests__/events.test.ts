import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EVENT_LABELS,
  type EventName,
} from "@com.synergy/frontend-backend-dashboard/platform/eventNames";
import {
  APP,
  BACKEND,
  codeOf,
  short,
  sourcesIn,
} from "../../__tests__/sources";

vi.setConfig({ testTimeout: 30_000 });
const { event } = vi.hoisted(() => ({ event: vi.fn() }));
vi.mock("@com.synergy/frontend-backend-dashboard/platform/events", () => ({
  emitEvent: event,
}));
vi.mock("@com.synergy/frontend-backend-dashboard/step", () => ({
  default: {},
}));
vi.mock("@com.synergy/frontend-backend-dashboard/submit", () => ({
  default: {},
}));
vi.mock("../../../app/[locale]/api/dashboard/_audit", () => ({}));

import { emitStepChange } from "../../../app/[locale]/api/dashboard/_currentStep";

const API = "apps/frontend/src/app/[locale]/api/dashboard";
const PROJECT = `${API}/submits/[id]`;
const B = "packages/frontend/backend/dashboard/src";
/** Marked with `viaImport` there: no rule, notice or mail follows. */
const IMPORTED = `${B}/dataImport/applyRows.ts`;

/** Where each event is sent. A new place belongs in here. */
const PLACES: Record<EventName, string[]> = {
  submitCreated: [`${API}/_createSubmit.ts`, IMPORTED],
  // By a person, by a rule, or by an Ablauf that also takes it back.
  stepChanged: [
    `${API}/_currentStep.ts`,
    `${B}/builder/ruleActions.ts`,
    `${B}/processes/processActions.ts`,
    `${B}/processes/undo.ts`,
  ],
  taskDone: [`${PROJECT}/steps/[stepId]/tasks/[taskId]/route.ts`],
  stepOverdue: [`${B}/orders/stepReminderRun.ts`],
  messageCreated: [`${API}/_messages.ts`],
  // By hand, or with what was asked for.
  fileAdded: [
    `${PROJECT}/vaults/[vaultId]/assets/route.ts`,
    `${B}/requests/requestFolder.ts`,
  ],
  // By mail, or noted by the office.
  offerSent: [
    `${PROJECT}/offers/[offerId]/action/route.ts`,
    `${PROJECT}/offers/_offers.ts`,
  ],
  offerAccepted: [`${PROJECT}/offers/[offerId]/answer/route.ts`],
  offerDeclined: [`${PROJECT}/offers/[offerId]/answer/route.ts`],
  bookingCreated: [`${B}/calendar/bookingEvents.ts`, IMPORTED],
  bookingMoved: [`${B}/calendar/bookingEvents.ts`],
  bookingCancelled: [`${API}/montage/bookings/[id]/cancel/route.ts`],
  invoiceReleased: [
    `${PROJECT}/invoices/[invoiceId]/action/route.ts`,
    IMPORTED,
  ],
  invoicePaid: [`${API}/_payments.ts`],
  projectClosed: [`${PROJECT}/closing/route.ts`],
  requestCreated: [`${B}/requests/requestStore.ts`],
  requestAnswered: [`${B}/requests/requestStore.ts`],
  requestAccepted: [`${B}/requests/requestStore.ts`],
  requestOverdue: [`${B}/requests/reminderRun.ts`],
  requestsComplete: [`${B}/requests/requestStore.ts`],
};

describe("the events", () => {
  const files = [...sourcesIn(APP), ...sourcesIn(BACKEND)].filter((file) =>
    /\bemit(?:Offer)?Event\(/.test(codeOf(file))
  );

  it.each(Object.keys(EVENT_LABELS) as EventName[])(
    "%s is sent where it happens",
    (name) => {
      const found = files.filter((file) => codeOf(file).includes(`"${name}"`));
      // The type of the helper for offers names all three.
      const helper = `${PROJECT}/offers/_offers.ts`;
      const expected = name.startsWith("offer")
        ? Array.from(new Set([...PLACES[name], helper]))
        : PLACES[name];
      expect(found.map(short).sort()).toEqual([...expected].sort());
    }
  );

  it("every way to a Montagetermin says so", () => {
    const placing = sourcesIn(APP).filter((file) =>
      /\b(?:re)?scheduleSubmit\(|\breserveSubmit\(/.test(codeOf(file))
    );
    expect(placing.length).toBeGreaterThan(3);
    for (const file of placing) {
      expect(codeOf(file), short(file)).toContain("emitPlaced(");
    }
  });
});

describe("emitStepChange", () => {
  beforeEach(() => event.mockReset());
  const change = (before: Record<string, unknown> | null, stepId: unknown) =>
    emitStepChange("submit-1", before, stepId, { dbUserId: "user-1" });

  it("says which step it was and which it is", async () => {
    await change({ currentStepId: "a" }, "b");
    await change({}, "a");
    expect(event.mock.calls.map(([, data]) => data)).toEqual([
      {
        submitId: "submit-1",
        byUserId: "user-1",
        stepId: "b",
        previousStepId: "a",
      },
      expect.objectContaining({ stepId: "a", previousStepId: null }),
    ]);
  });

  it.each([
    ["the same step", { currentStepId: "a" }, "a"],
    ["something else was saved", { currentStepId: "a" }, undefined],
    ["no step any more", { currentStepId: "a" }, null],
    ["nothing was saved", null, "a"],
  ])("is quiet: %s", async (_case, before, stepId) => {
    await change(before, stepId);
    expect(event).not.toHaveBeenCalled();
  });
});
