import { describe, expect, it } from "vitest";
import {
  dashboardPath,
  fileName,
  isAppPath,
  isHandoverPath,
  linkUse,
  pageAfterSignIn,
} from "../links";

const origin = "https://www.synergie.cc";
const use = (href: string, hasDownload = false) =>
  linkUse({ href, origin, hasDownload });

describe("a link inside the app", () => {
  it("stays in the window only for the dashboard and the sign-in", () => {
    expect(use("/at-AT/dashboard/submits/1")).toBe("page");
    expect(use(`${origin}/en/dashboard`)).toBe("page");
    expect(use("/sign-in?redirect_url=x")).toBe("page");
    expect(use("/at-AT/leistungen")).toBe("outside");
    expect(use("/")).toBe("outside");
    expect(use("/at-AT/dashboards")).toBe("outside");
    expect(use("https://www.synergie.cc.example.com/dashboard")).toBe(
      "outside"
    );
    expect(use("https://example.com/at-AT/dashboard")).toBe("outside");
  });

  it("hands files to the device", () => {
    const file = "/api/dashboard/submits/1/files?id=2";
    expect(use(file)).toBe("open");
    expect(use(`${file}&download=1`)).toBe("save");
    expect(use(`/at-AT${file}`, true)).toBe("save");
    expect(use(`blob:${origin}/123`)).toBe("open");
    expect(use(`blob:${origin}/123`, true)).toBe("save");
  });

  it("leaves phone numbers and mail addresses alone", () => {
    expect(use("tel:+43123")).toBe("none");
    expect(use("mailto:a@example.com")).toBe("none");
    expect(use("javascript:alert(1)")).toBe("none");
    expect(use("http://[kaputt")).toBe("none");
  });
});

describe("pages of the app", () => {
  it("are the dashboard and the sign-in, in both languages", () => {
    for (const path of ["/dashboard", "/en/dashboard/x", "/at-AT/sign-in"]) {
      expect(isAppPath(path)).toBe(true);
    }
    for (const path of ["/", "/at-AT", "/en/sign-up", "/app-anmeldung"]) {
      expect(isAppPath(path)).toBe(false);
    }
    expect(isHandoverPath("/at-AT/app-anmeldung")).toBe(true);
    expect(isHandoverPath("/at-AT/dashboard")).toBe(false);
  });

  it("are the only ones a notification opens", () => {
    expect(dashboardPath("/at-AT/dashboard/submits/1", origin)).toBe(
      "/at-AT/dashboard/submits/1"
    );
    for (const link of [
      "/at-AT/leistungen",
      "//example.com/at-AT/dashboard",
      "https://example.com/at-AT/dashboard",
      "/at-AT/dashboard/../leistungen",
      "javascript:alert(1)",
    ]) {
      expect(dashboardPath(link, origin)).toBeNull();
    }
  });

  it("are the only ones to go on to after signing in", () => {
    const after = (url: string) =>
      pageAfterSignIn(`?redirect_url=${encodeURIComponent(url)}`, origin);
    expect(after(`${origin}/at-AT/dashboard/submits/1?a=b`)).toBe(
      "/at-AT/dashboard/submits/1?a=b"
    );
    expect(after("/en/dashboard")).toBe("/en/dashboard");
    for (const url of [
      "",
      "https://example.com/at-AT/dashboard",
      "https://www.synergie.cc.example.com/at-AT/dashboard",
      "/at-AT/leistungen",
    ]) {
      expect(after(url)).toBe("/at-AT/dashboard");
    }
    expect(pageAfterSignIn("", origin)).toBe("/at-AT/dashboard");
    expect(pageAfterSignIn("", origin, "en")).toBe("/en/dashboard");
  });
});

describe("the name of a file", () => {
  const url = `${origin}/api/dashboard/submits/1/files?id=2`;
  const pdf = "application/pdf";

  it("is what the page or the server calls it", () => {
    expect(fileName({ wanted: "Angebot 1.pdf", url, type: pdf })).toBe(
      "Angebot 1.pdf"
    );
    expect(
      fileName({
        disposition: `attachment; filename="Plan _.pdf"; filename*=UTF-8''Plan%20%C3%9C.pdf`,
        url,
        type: pdf,
      })
    ).toBe("Plan Ü.pdf");
    expect(
      fileName({ disposition: 'inline; filename="Plan.pdf"', url, type: pdf })
    ).toBe("Plan.pdf");
  });

  it("always has an ending the device can go by", () => {
    expect(fileName({ url, type: pdf })).toBe("Datei.pdf");
    expect(fileName({ wanted: "Protokoll", url, type: `${pdf};q=1` })).toBe(
      "Protokoll.pdf"
    );
    expect(fileName({ url: `${origin}/bild/dach.jpg`, type: "" })).toBe(
      "dach.jpg"
    );
    expect(fileName({ url: "blob:x", type: "unbekannt" })).toBe("Datei");
  });
});
