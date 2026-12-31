import { describe, it, expect } from "vitest";
import { OPERATOR_ID } from "../../platform/tenant";
import {
  buildUserUploadPath,
  normalizeUploadContentType,
  sanitizeStorageSegment,
} from "../bunny";

describe("sanitizeStorageSegment", () => {
  it("keeps only URL-safe characters", () => {
    expect(sanitizeStorageSegment("Zählerstand März 2026.pdf")).toBe(
      "Za_hlerstand_Ma_rz_2026.pdf"
    );
    expect(sanitizeStorageSegment("a/b\\c?d#e%20")).toBe("a_b_c_d_e_20");
  });

  it("never yields '.' or '..' segments", () => {
    expect(sanitizeStorageSegment("..")).toBe("_");
    expect(sanitizeStorageSegment(".")).toBe("_");
    expect(sanitizeStorageSegment("../../etc/passwd")).toBe("__.._etc_passwd");
    expect(sanitizeStorageSegment("")).toBe("file");
  });

  it("truncates long values", () => {
    expect(sanitizeStorageSegment("x".repeat(500))).toHaveLength(200);
    expect(sanitizeStorageSegment("x".repeat(500), 10)).toHaveLength(10);
  });
});

describe("buildUserUploadPath", () => {
  it("keeps the historic user-upload layout", () => {
    const path = buildUserUploadPath({
      companyId: OPERATOR_ID,
      area: "dashboard",
      scopeKey: "665f1c2e9b1e8a0012345678-665f1c2e9b1e8a0087654321",
      filename: "Dach Foto.JPG",
    });
    expect(path).toMatch(
      /^user-upload\/dashboard\/665f1c2e9b1e8a0012345678-665f1c2e9b1e8a0087654321\/synergy-upload-[0-9a-f]{12}-Dach_Foto\.JPG$/
    );
  });

  it("produces paths that need no URL encoding and differ per call", () => {
    const a = buildUserUploadPath({
      companyId: OPERATOR_ID,
      area: "funnel",
      scopeKey: "question 1/form#2",
      filename: "ä ö ü.png",
    });
    const b = buildUserUploadPath({
      companyId: OPERATOR_ID,
      area: "funnel",
      scopeKey: "question 1/form#2",
      filename: "ä ö ü.png",
    });
    expect(a).toMatch(/^[\w.\-/]+$/);
    expect(a.split("/")).toHaveLength(4);
    expect(a).not.toBe(b);
  });
});

describe("normalizeUploadContentType", () => {
  it("accepts well-formed MIME types and strips parameters", () => {
    expect(normalizeUploadContentType("image/heic")).toBe("image/heic");
    expect(normalizeUploadContentType("Video/MP4")).toBe("video/mp4");
    expect(normalizeUploadContentType("text/plain; charset=utf-8")).toBe(
      "text/plain"
    );
    expect(
      normalizeUploadContentType(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      )
    ).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
  });

  it("maps aliases like the Edge Script does", () => {
    expect(normalizeUploadContentType("image/jpg")).toBe("image/jpeg");
    expect(normalizeUploadContentType("image/pjpeg")).toBe("image/jpeg");
  });

  it("falls back to application/octet-stream", () => {
    expect(normalizeUploadContentType("")).toBe("application/octet-stream");
    expect(normalizeUploadContentType(undefined)).toBe(
      "application/octet-stream"
    );
    expect(normalizeUploadContentType("not a mime")).toBe(
      "application/octet-stream"
    );
    expect(normalizeUploadContentType("text/html\r\nX-Evil: 1")).toBe(
      "application/octet-stream"
    );
  });
});
