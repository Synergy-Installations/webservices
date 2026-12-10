import { describe, expect, it } from "vitest";
import { buildAccessRequestMail } from "../accessRequestMail";

const base = {
  projectName: "Dach – Berger",
  requesterName: "Anna Berger",
  requesterEmail: "anna@example.com",
  message: "",
  reviewUrl: "https://synergie.cc/at-AT/dashboard",
};

describe("buildAccessRequestMail", () => {
  it("names the person and the project", () => {
    const mail = buildAccessRequestMail(base);
    expect(mail.subject).toBe("Antrag auf Zugriff zum Projekt „Dach – Berger“");
    expect(mail.text).toContain(
      "Anna Berger (anna@example.com) möchte im Projekt „Dach – Berger“ mitarbeiten"
    );
    expect(mail.text).toContain(
      "Antrag ansehen: https://synergie.cc/at-AT/dashboard"
    );
    expect(mail.text).not.toContain("Nachricht:");
  });

  it("uses the e-mail address without a name and shows the note", () => {
    const mail = buildAccessRequestMail({
      ...base,
      requesterName: "",
      message: "Ich bin der Elektriker.",
    });
    expect(mail.text).toContain(
      "anna@example.com möchte im Projekt „Dach – Berger“ mitarbeiten"
    );
    expect(mail.text).toContain("Nachricht: „Ich bin der Elektriker.“");
  });

  it("escapes what users typed in the HTML part", () => {
    const mail = buildAccessRequestMail({
      ...base,
      requesterName: "<b>Anna</b>",
      message: '<script>alert("x")</script>',
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>Anna</b>");
    expect(mail.html).toContain("&lt;script&gt;");
  });
});
