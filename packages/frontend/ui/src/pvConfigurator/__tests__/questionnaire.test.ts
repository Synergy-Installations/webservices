import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_PV_PLAN,
  newPvArea,
  type PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import german from "../../../../shared/internationalization/messages/at-AT.json";
import english from "../../../../shared/internationalization/messages/en.json";
import { findFormByUid } from "../../shared/funnel/utils/funnelHelpers";
import {
  addressIn,
  applyPlan,
  planIn,
  questionnaireWith,
} from "../questionnaire";

const plan: PvPlan = {
  ...EMPTY_PV_PLAN,
  situation: "house",
  areas: [{ ...newPvArea("area-1"), areaM2: 60, tilt: 35 }],
  size: { kwp: 8, storageKwh: 10 },
};
const contact = {
  name: "Max Beispiel",
  email: "max@example.com",
  phone: "+43 660 1234567",
  address: "Beispielweg 1",
  message: "",
};
const filled = (messages: any, changes: Partial<PvPlan> = {}) =>
  questionnaireWith(
    messages.LandingPage.ContactUs.Funnel.questions,
    { ...plan, ...changes },
    contact
  );
const form = (elements: any, uid: string) =>
  findFormByUid(elements, uid)?.form as any;

describe.each([
  ["German", german],
  ["English", english],
])("questionnaireWith (%s)", (_language, messages) => {
  it("keeps the plan and fills in what it answers", () => {
    const elements = filled(messages);
    expect(planIn(elements)).toEqual(plan);
    expect(addressIn(elements)).toBe("Beispielweg 1");
    expect(form(elements, "submit-form-email").selected.inputValue).toBe(
      "max@example.com"
    );
    for (const uid of [
      "project-pv-plan-configurator",
      "interested-products-range-2",
      "interested-products-range-dachneigung",
      "interested-products-komponenten-cards",
    ]) {
      expect(form(elements, uid).message.type, uid).toBe("success");
    }
  });
});

describe("what the browser remembers from the questionnaire", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is not sent along, for nobody sees it here", () => {
    const old = "Wunschtermin vom letzten Jahr";
    const storage = { getItem: () => old, setItem: () => undefined };
    vi.stubGlobal("window", { localStorage: storage });
    vi.stubGlobal("localStorage", storage);
    const { questions } = german.LandingPage.ContactUs.Funnel;
    for (const own of [plan, null]) {
      const elements = questionnaireWith(questions, own, contact);
      expect(JSON.stringify(elements)).not.toContain(old);
      expect(form(elements, "submit-form-name").selected.inputValue).toBe(
        contact.name
      );
    }
  });
});

describe("applyPlan", () => {
  const tilt = "interested-products-range-dachneigung";
  const cards = "interested-products-komponenten-cards";

  it("replaces the answers of the former plan", () => {
    const elements = filled(german);
    const before = form(elements, cards).selected.selectedOptionsUid.length;
    applyPlan(elements, { ...plan, size: { kwp: 8, storageKwh: 0 } });
    const after = form(elements, cards).selected.selectedOptionsUid.length;
    expect(after).toBe(before - 1);
  });

  it("takes its answers out again, but not what somebody changed", () => {
    const elements = filled(german);
    form(elements, tilt).selected.selectedValue = "20";
    applyPlan(elements, null);
    expect(planIn(elements)).toBeNull();
    expect(form(elements, cards).selected.selectedOptionsUid).toEqual([]);
    expect(form(elements, cards).message.type).toBe("info");
    expect(form(elements, tilt).selected.selectedValue).toBe("20");
    expect(addressIn(elements)).toBe("Beispielweg 1");
  });
});
