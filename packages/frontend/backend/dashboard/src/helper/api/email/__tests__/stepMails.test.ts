import { describe, it, expect } from "vitest";
import { buildMessageMail, formatMailDate } from "../messageMail";
import {
  buildStepAssignmentMail,
  stepRightsLabel,
} from "../stepAssignmentMail";

describe("buildMessageMail", () => {
  const input = {
    place: "step" as const,
    placeTitle: "Elektro",
    projectName: "PV-Anlage – Anna Muster",
    senderName: "Max <Sub>",
    message: "Kabel fehlt\n<script>alert(1)</script>",
    earlier: [
      {
        senderName: "Anna",
        createdAt: "2026-12-09T13:05:00.000Z",
        message: "x".repeat(600),
      },
    ],
    replyUrl: "https://example.com/at-AT/dashboard/submits/s1/steps/st1/chat",
  };

  it("says where and who, with the reply link", () => {
    const mail = buildMessageMail(input);
    expect(mail.subject).toBe(
      "Neue Nachricht im Schritt „Elektro“ (Projekt „PV-Anlage – Anna Muster“)"
    );
    expect(mail.text).toContain("Max <Sub> hat im Schritt „Elektro“");
    expect(mail.text).toContain(`Jetzt antworten: ${input.replyUrl}`);
    expect(mail.html).toContain(`href="${input.replyUrl}"`);
  });

  it("escapes what users wrote and keeps line breaks", () => {
    const mail = buildMessageMail(input);
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.html).toContain("Max &lt;Sub&gt;");
    expect(mail.html).toContain("Kabel fehlt<br>");
  });

  it("shortens earlier messages and shows Austrian time", () => {
    const mail = buildMessageMail(input);
    expect(mail.text).toContain(`${"x".repeat(500)} …`);
    expect(formatMailDate("2026-12-09T13:05:00.000Z")).toBe("9.12.2026, 14:05");
  });

  it("says why it comes: as a participant, or as an admin", () => {
    expect(buildMessageMail(input).text).toContain(
      "weil Sie an diesem Schritt teilnehmen."
    );
    const toAdmins = buildMessageMail({ ...input, toAdmins: true });
    for (const part of [toAdmins.text, toAdmins.html]) {
      expect(part).toContain(
        "als Admin, weil an diesem Schritt sonst niemand aus dem Büro teilnimmt."
      );
      expect(part).not.toContain("weil Sie an diesem Schritt teilnehmen");
    }
  });

  it("chat groups say chat", () => {
    expect(buildMessageMail({ ...input, place: "chat" }).subject).toContain(
      "im Chat „Elektro“"
    );
  });
});

describe("buildStepAssignmentMail", () => {
  const input = {
    stepTitle: "Elektro",
    projectName: "PV-Anlage",
    assignerName: "Anna Berger",
    assigneeName: "Max",
    rights: ["read", "messages", "documents"],
    actionUrl:
      "https://example.com/at-AT/dashboard/submits/s1/steps/st1/general",
    hasAccount: true,
    companyName: "Synergie",
  };

  it("names step, project, rights and the link", () => {
    const mail = buildStepAssignmentMail(input);
    expect(mail.subject).toBe(
      "Sie wurden dem Schritt „Elektro“ zugewiesen (Projekt „PV-Anlage“)"
    );
    expect(mail.text).toContain("Hallo Max,");
    expect(mail.text).toContain("Ihre Rechte: Lesen, Schreiben, Dokumente.");
    expect(mail.text).toContain(`Schritt öffnen: ${input.actionUrl}`);
  });

  it("without an account the button leads to the registration", () => {
    const mail = buildStepAssignmentMail({ ...input, hasAccount: false });
    expect(mail.text).toContain("Konto anlegen:");
  });

  it("escapes names and titles", () => {
    const mail = buildStepAssignmentMail({
      ...input,
      stepTitle: "<b>x</b>",
      assignerName: "A & B",
    });
    expect(mail.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(mail.html).toContain("A &amp; B");
  });

  it("old write rights read like the rules", () => {
    expect(stepRightsLabel(["read", "write"])).toBe(
      "Lesen, Schreiben, Dokumente"
    );
    expect(stepRightsLabel([])).toBe("Lesen");
  });
});
