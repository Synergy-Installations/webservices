import { describe, expect, it } from "vitest";
import {
  describeOwnRequest,
  formatDateTime,
  OwnRequestState,
  requestErrorText,
  timeAgo,
} from "../accessRequestDisplay";

const none: OwnRequestState = {
  hasAccess: false,
  status: "none",
  requestedAt: null,
  decidedAt: null,
  canRequest: true,
  retryAt: null,
};

describe("formatDateTime", () => {
  it("shows day and time in Vienna", () => {
    expect(formatDateTime("2026-12-10T13:30:00.000Z", "Europe/Vienna")).toBe(
      "10.12.2026 um 14:30"
    );
  });

  it("is empty for broken dates", () => {
    expect(formatDateTime("nope")).toBe("");
  });
});

describe("describeOwnRequest", () => {
  it("offers to ask for access", () => {
    const text = describeOwnRequest(none);
    expect(text.tone).toBe("ask");
    expect(text.canRequest).toBe(true);
    expect(text.title).toBe("Sie haben keinen Zugriff auf dieses Projekt");
  });

  it("shows an open request with its time", () => {
    const text = describeOwnRequest(
      {
        ...none,
        status: "pending",
        requestedAt: "2026-12-10T13:30:00.000Z",
        canRequest: false,
      },
      "Europe/Vienna"
    );
    expect(text.tone).toBe("waiting");
    expect(text.canRequest).toBe(false);
    expect(text.text).toBe(
      "Gesendet am 10.12.2026 um 14:30. Sie bekommen eine E-Mail, sobald Sie freigeschaltet sind."
    );
  });

  it("says from when to ask again after a no", () => {
    const text = describeOwnRequest(
      {
        ...none,
        status: "rejected",
        canRequest: false,
        retryAt: "2026-12-11T13:30:00.000Z",
      },
      "Europe/Vienna"
    );
    expect(text.tone).toBe("declined");
    expect(text.text).toBe(
      "Sie können ab 11.12.2026 um 14:30 einen neuen Antrag stellen."
    );
  });

  it("lets people ask again once the wait is over", () => {
    const text = describeOwnRequest({ ...none, status: "rejected" });
    expect(text.canRequest).toBe(true);
    expect(text.title).toBe("Ihr letzter Antrag wurde abgelehnt");
  });

  it("explains a removed access", () => {
    expect(describeOwnRequest({ ...none, status: "approved" }).text).toMatch(
      /inzwischen entfernt/
    );
  });

  it("says when the person is let in", () => {
    const text = describeOwnRequest({ ...none, hasAccess: true });
    expect(text.tone).toBe("granted");
    expect(text.canRequest).toBe(false);
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");
  it("counts minutes, hours and days", () => {
    expect(timeAgo("2026-12-10T11:59:40.000Z", now)).toBe("gerade eben");
    expect(timeAgo("2026-12-10T11:55:00.000Z", now)).toBe("vor 5 Minuten");
    expect(timeAgo("2026-12-10T11:00:00.000Z", now)).toBe("vor 1 Stunde");
    expect(timeAgo("2026-12-10T07:00:00.000Z", now)).toBe("vor 5 Stunden");
    expect(timeAgo("2026-12-08T12:00:00.000Z", now)).toBe("vor 2 Tagen");
  });
});

describe("requestErrorText", () => {
  it("shows the German text of the server", () => {
    expect(
      requestErrorText({
        status: 409,
        data: { error: "Dieser Antrag wurde schon entschieden." },
      })
    ).toBe("Dieser Antrag wurde schon entschieden.");
  });

  it("replaces internal English texts", () => {
    expect(
      requestErrorText({
        status: 403,
        data: { error: "Unauthorized or not enough rights" },
      })
    ).toBe("Dafür fehlen Ihnen die Rechte.");
    expect(requestErrorText({ status: "FETCH_ERROR" })).toBe(
      "Das hat nicht geklappt. Bitte versuchen Sie es noch einmal."
    );
  });
});
