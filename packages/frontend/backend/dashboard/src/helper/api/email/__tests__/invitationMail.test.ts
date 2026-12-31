import { describe, it, expect } from "vitest";
import {
  buildInvitationMail,
  escapeHtml,
  rightsLabel,
} from "../invitationMail";

const base = {
  projectName: "Dachsanierung – Berger",
  inviterName: "Anna Muster",
  inviteeName: "Karl",
  rights: ["read", "write"],
  actionUrl: "https://example.app/sign-up?x=1&y=2",
  projectUrl: "https://example.app/at-AT/dashboard/submits/abc/steps",
  companyName: "Synergie",
};

describe("buildInvitationMail", () => {
  it("invitation: sign-up button, rights and a way in for existing accounts", () => {
    const mail = buildInvitationMail({ ...base, kind: "invite" });
    expect(mail.subject).toBe("Einladung zum Projekt „Dachsanierung – Berger“");
    expect(mail.text).toContain("Hallo Karl,");
    expect(mail.text).toContain(
      "Anna Muster hat Sie zum Projekt „Dachsanierung – Berger“ eingeladen."
    );
    expect(mail.text).toContain("Ihre Rechte: Lesen, Schreiben.");
    expect(mail.text).toContain(`Einladung annehmen: ${base.actionUrl}`);
    expect(mail.text).toContain(base.projectUrl);
    expect(mail.html).toContain(
      'href="https://example.app/sign-up?x=1&amp;y=2"'
    );
  });

  it("added: link to the project, no sign-up text", () => {
    const mail = buildInvitationMail({ ...base, kind: "added" });
    expect(mail.subject).toBe(
      "Sie wurden zum Projekt „Dachsanierung – Berger“ hinzugefügt"
    );
    expect(mail.text).toContain(`Projekt öffnen: ${base.actionUrl}`);
    expect(mail.text).not.toContain("kostenlos");
  });

  it("escapes what users typed in the HTML part", () => {
    const mail = buildInvitationMail({
      ...base,
      kind: "invite",
      projectName: '<img src=x onerror="alert(1)">',
      inviterName: "<b>Boss</b>",
      inviteeName: "",
    });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).toContain(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"
    );
    expect(mail.text).toContain("Hallo,");
  });

  it("without inviter name it still reads well", () => {
    const mail = buildInvitationMail({
      ...base,
      kind: "invite",
      inviterName: "",
    });
    expect(mail.text).toContain("Das Team von Synergie hat Sie");
  });
});

describe("rightsLabel and escapeHtml", () => {
  it("German labels, unknown rights left out", () => {
    expect(rightsLabel(["read", "assignRights", "x"])).toBe(
      "Lesen, Rechte zuteilen"
    );
    expect(rightsLabel([])).toBe("Lesen");
    expect(escapeHtml(`a&b<c>"d"'e'`)).toBe(
      "a&amp;b&lt;c&gt;&quot;d&quot;&#39;e&#39;"
    );
  });
});
