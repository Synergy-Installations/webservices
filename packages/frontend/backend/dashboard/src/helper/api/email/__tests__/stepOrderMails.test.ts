import { describe, expect, it } from "vitest";
import { stepText } from "../../../../templates/stepTexts";
import { remindersByPerson } from "../../../../orders/stepReminder";
import { stepChangeMail, wantsCustomerMail } from "../stepChangeMail";
import { MAX_REMINDER_ITEMS, stepReminderMail } from "../stepReminderMail";

describe("mail to the customer at the next step", () => {
  const url = "https://example.com/at-AT/dashboard/submits/1";

  it("says the same as the page", () => {
    const text = stepText("Montage");
    const mail = stepChangeMail({
      stepTitle: "Montage",
      text,
      customerName: "Anna Berger",
      projectUrl: url,
    });
    expect(mail.subject).toBe("Ihr Projekt geht weiter: Montage");
    expect(mail.text).toContain("Hallo Anna Berger,");
    expect(mail.text).toContain(text.meaning);
    expect(mail.text).toContain(text.customer);
    expect(mail.text).toContain(`Zur Anfrage: ${url}`);
  });

  it("works for a step with its own title", () => {
    const mail = stepChangeMail({
      stepTitle: "Gerüst <holen>",
      text: stepText("Gerüst <holen>"),
      customerName: "",
      projectUrl: url,
    });
    expect(mail.text).toContain("jetzt beim Schritt „Gerüst <holen>“.");
    expect(mail.html).not.toContain("<holen>");
  });

  it("goes out only if everything fits", () => {
    const fine = {
      requested: true,
      featureOn: true,
      mayChangeStatus: true,
      before: "a",
      after: "b",
      emailAddress: "kunde@example.com",
    };
    expect(wantsCustomerMail(fine)).toBe(true);
    expect(wantsCustomerMail({ ...fine, before: null })).toBe(true);
    for (const wrong of [
      { requested: "true" },
      { requested: undefined },
      { featureOn: false },
      { mayChangeStatus: false },
      { after: "a" },
      { after: null },
      { emailAddress: " " },
      { emailAddress: undefined },
    ]) {
      expect(wantsCustomerMail({ ...fine, ...wrong })).toBe(false);
    }
  });
});

describe("the daily reminder", () => {
  const step = (over: Partial<Parameters<typeof remindersByPerson>[0][0]>) => ({
    _id: "s1",
    submitId: "x",
    title: "Planung",
    dueDate: "2027-01-07",
    assigneeId: "anna",
    ...over,
  });

  it("collects the due steps of each person, overdue ones first", () => {
    const reminders = remindersByPerson(
      [
        step({}),
        step({ _id: "s2", dueDate: "2027-01-05" }),
        step({ _id: "s3", dueDate: "2027-01-09" }),
        step({ _id: "s4", dueDate: "2027-01-10" }),
        step({ _id: "s5", dueDate: "2027-01-01", assigneeId: "ben" }),
        step({ _id: "s6", dueDate: "2027-01-01", assigneeId: "cem" }),
      ],
      new Set(["s6"]),
      "2027-01-07",
      2
    );
    expect(
      Array.from(reminders).map(([person, items]) => [
        person,
        items.map((item) => [item._id, item.isOverdue]),
      ])
    ).toEqual([
      ["ben", [["s5", true]]],
      [
        "anna",
        [
          ["s2", true],
          ["s1", false],
          ["s3", false],
        ],
      ],
    ]);
  });

  it("is one mail with links, whatever the number", () => {
    const items = Array.from({ length: MAX_REMINDER_ITEMS + 3 }, (_, n) => ({
      projectName: "Dach West",
      stepTitle: `Schritt ${n}`,
      dueDate: "2027-01-05",
      isOverdue: n < 2,
      url: `https://example.com/s/${n}`,
    }));
    const mail = stepReminderMail({
      name: "Anna",
      items,
      dashboardUrl: "https://example.com/dashboard",
    });
    expect(mail.subject).toBe("23 Schritte zu erledigen, 2 überfällig");
    expect(mail.text).toContain("Und 3 weitere im Dashboard.");
    expect(mail.text).toContain("https://example.com/s/0");
    expect(
      stepReminderMail({
        name: "",
        items: items.slice(5, 6),
        dashboardUrl: "https://example.com",
      }).subject
    ).toBe("1 Schritt zu erledigen");
  });
});
