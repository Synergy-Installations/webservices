import { describe, expect, it } from "vitest";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import {
  confirmationMail,
  contactOfficeMail,
  escapeHtml,
  funnelOfficeMail,
} from "../mails";
import { contactFormSchema, contactFunnelSchema } from "../schemas";

const HOST = "https://synergy-webservices-assets.b-cdn.net";
const MARKUP = `<a href="https://example.com">x</a>`;
const file = (patch = {}) => ({
  name: "Plan.pdf",
  size: 2048,
  status: "uploaded",
  downloadUrl: `${HOST}/user-upload/contact-form/Plan.pdf`,
  ...patch,
});

describe("escapeHtml", () => {
  it("masks everything that can leave a text or an attribute", () => {
    expect(escapeHtml(`<b class="x">'&'</b>`)).toBe(
      "&lt;b class=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/b&gt;"
    );
    expect(escapeHtml(undefined)).toBe("");
  });
});

describe("contact form", () => {
  const valid = {
    to: " visitor@example.com ",
    message: "Erste Zeile\nZweite Zeile",
    formData: {
      name: "Test",
      email: "visitor@example.com",
      phone: "",
      servicesSelection: ["Planung", "Analysen"],
      message: "Erste Zeile\nZweite Zeile",
      fileUpload: [file()],
    },
  };

  it("accepts what the form sends and drops unknown fields", () => {
    const form = contactFormSchema.parse({
      ...valid,
      subject: "x",
      formData: { ...valid.formData, extra: "x" },
    });
    expect(form.to).toBe("visitor@example.com");
    expect(form).not.toHaveProperty("subject");
    expect(form.formData).not.toHaveProperty("extra");

    const { html } = contactOfficeMail(form);
    expect(html).toContain("Erste Zeile<br>Zweite Zeile");
    expect(html).toContain("Planung, Analysen");
    // The mail leads to the login, not to the file.
    expect(html).toContain(
      'href="https://synergiemontagen.eco/dashboard/kontaktdateien?file=%2Fuser-upload%2Fcontact-form%2FPlan.pdf"'
    );
    expect(html).not.toContain(`${HOST}/user-upload`);
    expect(html).not.toContain("Telefon");
  });

  it.each([
    "",
    "visitor",
    "a@example.com, b@example.com",
    "a@example.com\nBcc: b@example.com",
    ["a@example.com", "b@example.com"],
    `${"a".repeat(250)}@example.com`,
  ])("rejects the recipient %j", (to) => {
    expect(contactFormSchema.safeParse({ ...valid, to }).success).toBe(false);
  });

  it("rejects texts that are too long", () => {
    const message = "x".repeat(10_001);
    expect(contactFormSchema.safeParse({ ...valid, message }).success).toBe(
      false
    );
  });

  it("masks every value in the office mail", () => {
    const { html } = contactOfficeMail(
      contactFormSchema.parse({
        to: "visitor@example.com",
        message: MARKUP,
        formData: {
          name: MARKUP,
          phone: MARKUP,
          servicesSelection: [MARKUP],
          fileUpload: [file({ name: MARKUP })],
        },
      })
    );
    expect(html).not.toContain('<a href="https://example.com');
    expect(html.split("&lt;a href=&quot;https://example.com").length).toBe(6);
  });

  it("names a file with a foreign link without linking it", () => {
    const { html } = contactOfficeMail(
      contactFormSchema.parse({
        ...valid,
        formData: {
          fileUpload: [file({ downloadUrl: "https://example.com/a.pdf" })],
        },
      })
    );
    expect(html).toContain("Plan.pdf");
    expect(html).not.toContain("example.com/a.pdf");
  });

  it.each([
    ["at-AT", german],
    ["en", english],
  ])("knows every element of the form (%s)", (_locale, messages) => {
    const known = [
      ...Object.keys(contactFormSchema.shape.formData.shape),
      // Both are sent at the top level as well: `to` and `message`.
      "email",
      "message",
    ];
    const elements = Object.keys(
      (messages as any).LandingPage.ContactUs.Form.elements
    );
    expect(elements.filter((key) => !known.includes(key))).toEqual([]);
  });
});

describe("questionnaire", () => {
  const funnel = (forms: unknown[], submitId?: string) =>
    contactFunnelSchema.parse({
      to: "visitor@example.com",
      submitId,
      formData: [{ questionTitle: "Frage", forms }],
    });

  it("lists all kinds of answers", () => {
    const { html } = funnelOfficeMail(
      funnel(
        [
          { formTitle: "Text", formType: "text", selected: "Antwort" },
          { formTitle: "Wahl", formType: "checkbox", selected: ["A", "B"] },
          { formTitle: "Zahl", formType: "number", selected: 12 },
          { formTitle: null, formType: "info" },
          {
            formTitle: "Datei",
            formType: "file-upload",
            selected: [
              `${HOST}/user-upload/funnel/a-b/synergy-upload-1a2b-Plan%20Dach.pdf`,
              "/user-upload/funnel/a-b/synergy-upload-1a2b-Foto.jpg",
            ],
          },
        ],
        "0123456789abcdef01234567"
      )
    );
    expect(html).toContain(">Antwort</td>");
    expect(html).toContain(">A, B</td>");
    expect(html).toContain(">12</td>");
    expect(html).toContain(
      '/dashboard/submits/0123456789abcdef01234567/angaben" style="color: #0CC0DF;">Plan Dach.pdf</a>'
    );
    expect(html).toContain(">Foto.jpg</a>");
    expect(html).not.toContain(`${HOST}/user-upload`);
    expect(html).toContain("/submits/0123456789abcdef01234567/steps");
    expect(html).not.toContain("undefined");
  });

  it("masks titles and answers and links only own files", () => {
    const { html } = funnelOfficeMail(
      funnel([
        { formTitle: MARKUP, formType: "text", selected: MARKUP },
        { formTitle: "x", formType: "checkbox", selected: [MARKUP] },
        {
          formTitle: "Datei",
          formType: "file-upload",
          selected: ["https://example.com/a.pdf", "javascript:alert(1)"],
        },
      ])
    );
    expect(html).not.toContain('href="https://example.com');
    expect(html).not.toContain('href="javascript');
    expect(html).toContain("&lt;a href=&quot;https://example.com");
  });

  it("rejects an id that is not one of ours", () => {
    expect(() => funnel([], `"><b>`)).toThrow();
    expect(() => funnel([], "../settings")).toThrow();
  });
});

describe("confirmation", () => {
  it("is a fixed text", () => {
    expect(confirmationMail("contact").html).toContain(
      "Wir haben Ihre Anfrage bekommen"
    );
    expect(confirmationMail("funnel").html).toContain(
      "https://synergiemontagen.eco/dashboard"
    );
  });
});

describe("forms of another company", () => {
  const brand = {
    name: "Holz & Müller",
    logoUrl: null,
    color: "#1a5f7a",
    dashboard: "https://holz.example/dashboard",
  };

  it("carry its name, and nothing of the operator", () => {
    for (const { subject, html } of [
      confirmationMail("contact", brand),
      confirmationMail("funnel", brand),
      contactOfficeMail(
        {
          to: "gast@example.com",
          message: "Hallo",
          formData: { name: "Gast" },
        } as never,
        brand
      ),
      funnelOfficeMail({ submitId: null, formData: [] } as never, brand),
    ]) {
      expect(`${subject} ${html}`).not.toMatch(/synergie|0cc0df/i);
      expect(html).toContain("Holz &amp; Müller");
    }
    expect(confirmationMail("funnel", brand).html).toContain(
      "https://holz.example/dashboard"
    );
  });
});
