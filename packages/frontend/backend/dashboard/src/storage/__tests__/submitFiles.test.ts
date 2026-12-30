import { describe, expect, it } from "vitest";
import {
  answerFilePath,
  answerFiles,
  contactFileUrl,
  contentDisposition,
  isContactFormPath,
  isCustomerFilePath,
  isPathOfSubmit,
  mayShowInBrowser,
  submitFileUrl,
  uploadedFileName,
} from "../submitFiles";

const SUBMIT = "0123456789abcdef01234567";
const OTHER = "abcdefabcdefabcdefabcdef";
const STEP = "111111111111111111111111";

describe("submitFileUrl", () => {
  it("is an address of the dashboard, never of the storage", () => {
    const url = submitFileUrl({
      submitId: SUBMIT,
      kind: "vault",
      itemId: STEP,
      filePath: "/user-upload/dashboard/x/Plan & Foto.pdf",
    });
    const parsed = new URL(url, "https://dashboard.example.com");
    expect(parsed.host).toBe("dashboard.example.com");
    expect(parsed.pathname).toBe(`/api/dashboard/submits/${SUBMIT}/files`);
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      kind: "vault",
      item: STEP,
      file: "/user-upload/dashboard/x/Plan & Foto.pdf",
    });
  });

  it("asks for the download separately", () => {
    const url = submitFileUrl(
      { submitId: SUBMIT, kind: "answers", filePath: "/a" },
      { download: true }
    );
    expect(url).toContain("download=1");
    expect(url).not.toContain("item=");
  });
});

describe("isPathOfSubmit", () => {
  it.each([
    `/user-upload/dashboard/${SUBMIT}/synergy-upload-1-a.pdf`,
    `user-upload/dashboard/${SUBMIT}-${STEP}/synergy-upload-1-a.pdf`,
    `/user-upload/dashboard/${SUBMIT}undefined/synergy-upload-1-Foto 1.jpg`,
  ])("accepts %s", (path) => expect(isPathOfSubmit(path, SUBMIT)).toBe(true));

  it.each([
    `/user-upload/dashboard/${OTHER}/synergy-upload-1-a.pdf`,
    `/user-upload/dashboard/${SUBMIT}/../${OTHER}/a.pdf`,
    `/user-upload/dashboard/${SUBMIT}/more/a.pdf`,
    `/user-upload/dashboard/${SUBMIT}/`,
    `/user-upload/dashboard/${SUBMIT}`,
    `/user-upload/funnel/${SUBMIT}/a.pdf`,
    `https://example.com/user-upload/dashboard/${SUBMIT}/a.pdf`,
    `/frontend/landingPage/logo.svg`,
    "",
    null,
    { path: "x" },
  ])("refuses %s", (path) => expect(isPathOfSubmit(path, SUBMIT)).toBe(false));

  it("needs a real id", () => {
    expect(isPathOfSubmit("/user-upload/dashboard//a.pdf", "")).toBe(false);
  });
});

it("isCustomerFilePath leaves the pictures of the website alone", () => {
  expect(isCustomerFilePath("/user-upload/funnel/a/b.pdf")).toBe(true);
  expect(isCustomerFilePath("funnel-uploads/session/b.pdf")).toBe(true);
  expect(isCustomerFilePath("/frontend/landingPage/hero.jpg")).toBe(false);
  expect(isCustomerFilePath("/user-upload/../frontend/a.jpg")).toBe(false);
});

describe("files in the answers", () => {
  it("finds the path in links, old links and ids", () => {
    const path = "/user-upload/funnel/a-b/synergy-upload-1-Plan 1.pdf";
    expect(
      answerFilePath({
        downloadUrl: `https://files.example.com${encodeURI(path)}`,
      })
    ).toBe(path);
    expect(
      answerFilePath({
        downloadUrl:
          "https://files.example.com./user-upload/contact-form/x/a.pdf",
      })
    ).toBe("/user-upload/contact-form/x/a.pdf");
    expect(
      answerFilePath({ downloadUrl: "", uid: "funnel-uploads/s/a.pdf" })
    ).toBe("/funnel-uploads/s/a.pdf");
  });

  it("does not follow a path to files of other Anfragen", () => {
    expect(
      answerFilePath({ uid: `/user-upload/dashboard/${OTHER}/a.pdf` })
    ).toBeNull();
    expect(answerFilePath({ uid: "pending-abc" })).toBeNull();
    expect(answerFilePath({ downloadUrl: "https://%" })).toBeNull();
    expect(answerFilePath(null)).toBeNull();
  });

  it("collects them from all questions", () => {
    const data = {
      a: {
        form: {
          f: {
            selected: {
              selectedFiles: [
                { name: "Dach.jpg", uid: "/user-upload/funnel/a/1.jpg" },
                { name: "x", uid: "pending-1" },
              ],
            },
          },
          g: { selected: {} },
        },
      },
      b: null,
    };
    const expected = [
      { name: "Dach.jpg", filePath: "/user-upload/funnel/a/1.jpg" },
    ];
    expect(answerFiles(data)).toEqual(expected);
    expect(answerFiles(new Map(Object.entries(data)))).toEqual(expected);
    expect(answerFiles(undefined)).toEqual([]);
  });
});

it("files of the contact form have their own address for the office", () => {
  const path = "/user-upload/contact-form/x/synergy-upload-1a2b-Plan 1.pdf";
  expect(isContactFormPath(path)).toBe(true);
  expect(isContactFormPath("/user-upload/funnel/x/a.pdf")).toBe(false);
  expect(isContactFormPath("/user-upload/contact-form/../funnel/a")).toBe(
    false
  );
  expect(
    new URL(contactFileUrl(path), "https://x.example").searchParams.get("file")
  ).toBe(path);
  expect(uploadedFileName(path)).toBe("Plan 1.pdf");
  expect(uploadedFileName("/a/old.pdf")).toBe("old.pdf");
  expect(uploadedFileName("")).toBe("Datei");
});

it("mayShowInBrowser only for harmless types", () => {
  for (const type of [
    "image/jpeg",
    "video/mp4",
    "audio/ogg",
    "application/pdf",
    "text/plain; charset=utf-8",
  ]) {
    expect(mayShowInBrowser(type)).toBe(true);
  }
  for (const type of [
    "text/html",
    "image/svg+xml",
    "application/xhtml+xml",
    "application/javascript",
    "",
    null,
  ]) {
    expect(mayShowInBrowser(type)).toBe(false);
  }
});

it("contentDisposition keeps umlauts and drops what breaks a header", () => {
  expect(contentDisposition('Pläne "neu"\r\nX: 1.pdf', "attachment")).toBe(
    "attachment; filename=\"Pl_ne neuX: 1.pdf\"; filename*=UTF-8''Pl%C3%A4ne%20neuX%3A%201.pdf"
  );
  expect(contentDisposition("\n", "inline")).toContain('filename="Datei"');
  expect(contentDisposition("😀".repeat(300), "inline")).toContain("%F0%9F");
});
