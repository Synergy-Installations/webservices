import { describe, expect, it } from "vitest";
import { COMPANY_RIGHTS, CUSTOMER_RIGHTS } from "../defaultMembers";
import { MANUAL_CREATOR_RIGHTS, type ManualSubmitEntry } from "../manualSubmit";
import { buildNewSubmit, companyStepMembers } from "../newSubmit";

const now = new Date("2026-12-18T10:00:00Z");
const office = { userUid: "office-uid", userAuthId: "user_office" };
const customer = { userUid: "customer-uid", userAuthId: null };
const people = { customer, companies: [office] };
const data = { q1: { form: {} } };
const manual = { source: "whatsapp", note: "Ruft zurück" } as ManualSubmitEntry;

const rightsOf = (record: Record<string, unknown>) =>
  Object.fromEntries(
    (record.members as { userUid: string; rights: string[] }[]).map(
      (member) => [member.userUid, member.rights]
    )
  );

describe("buildNewSubmit", () => {
  it("stores the source, the content and the default members", () => {
    const record = buildNewSubmit(
      {
        source: "pv-configurator",
        data,
        emailAddress: " eva@example.com ",
        title: "PV 8 kWp",
      },
      people,
      null,
      now
    );
    expect(record).toMatchObject({
      source: "pv-configurator",
      data,
      emailAddress: "eva@example.com",
      title: "PV 8 kWp",
    });
    expect(rightsOf(record)).toEqual({
      "office-uid": [...COMPANY_RIGHTS],
      "customer-uid": [...CUSTOMER_RIGHTS],
    });
  });

  it("keeps nothing else: no status, visibility, ids or empty fields", () => {
    const record = buildNewSubmit(
      {
        source: "funnel",
        data,
        emailAddress: "",
        title: "  ",
        ...({ status: { code: "x" }, visibility: "public", _id: "1" } as {}),
      },
      { customer: null, companies: [] },
      null,
      now
    );
    expect(Object.keys(record).sort()).toEqual(["data", "members", "source"]);
    expect(record.members).toEqual([]);
  });

  it("adds the creator only when one is given", () => {
    const record = buildNewSubmit(
      { source: "manual", data, manual },
      people,
      {
        userUid: "creator-uid",
        userAuthId: "user_creator",
        rights: MANUAL_CREATOR_RIGHTS,
      },
      now
    );
    expect(record.manual).toBe(manual);
    expect(rightsOf(record)["creator-uid"]).toEqual([...MANUAL_CREATOR_RIGHTS]);
  });

  it("stores `manual` only for Anfragen entered by hand", () => {
    const record = buildNewSubmit(
      { source: "funnel", data, manual },
      people,
      null,
      now
    );
    expect(record).not.toHaveProperty("manual");
  });
});

describe("companyStepMembers", () => {
  it("leaves out the creator if they are the company's user", () => {
    expect(
      companyStepMembers([office], { userUid: "office-uid" }, now)
    ).toEqual([]);
    expect(
      companyStepMembers([office], null, now).map((member) => member.userUid)
    ).toEqual(["office-uid"]);
  });
});
