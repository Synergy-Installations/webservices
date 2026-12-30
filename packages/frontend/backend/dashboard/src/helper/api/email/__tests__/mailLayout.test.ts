import { describe, expect, it } from "vitest";
import { buildDashboardMail } from "../mailLayout";

describe("buildDashboardMail", () => {
  it("has the same content as text and as HTML", () => {
    const mail = buildDashboardMail({
      subject: "Ihr Angebot",
      name: "Maria Muster",
      paragraphs: ["Ihr Angebot ist fertig.", "Zeile 1\nZeile 2"],
      facts: [["Gültig bis", "31.01.2027"]],
      button: {
        label: "Angebot ansehen",
        url: "https://example.com/a?b=1&c=2",
      },
      footer: "Sie bekommen diese E-Mail, weil Sie angefragt haben.",
    });
    expect(mail.text).toBe(
      [
        "Hallo Maria Muster,",
        "",
        "Ihr Angebot ist fertig.",
        "",
        "Zeile 1\nZeile 2",
        "",
        "Gültig bis: 31.01.2027",
        "",
        "Angebot ansehen: https://example.com/a?b=1&c=2",
        "",
        "Sie bekommen diese E-Mail, weil Sie angefragt haben.",
      ].join("\n")
    );
    expect(mail.html).toContain("Zeile 1<br>Zeile 2");
    expect(mail.html).toContain('href="https://example.com/a?b=1&amp;c=2"');
  });

  it("lets nobody write into the mail", () => {
    const { html, subject } = buildDashboardMail({
      subject: "Angebot\r\nBcc: alle@example.com",
      name: "<b>x</b>",
      paragraphs: ["<script>1</script>"],
      facts: [["<i>", "<u>"]],
    });
    expect(subject).toBe("Angebot Bcc: alle@example.com");
    expect(html).not.toMatch(/<(b|script|i|u)>/);
    expect(() =>
      buildDashboardMail({
        subject: "x",
        paragraphs: [],
        button: { label: "x", url: "javascript:alert(1)" },
      })
    ).toThrow();
  });

  it("greets without a name", () => {
    expect(buildDashboardMail({ subject: "x", paragraphs: ["y"] }).text).toBe(
      "Hallo,\n\ny"
    );
  });
});
