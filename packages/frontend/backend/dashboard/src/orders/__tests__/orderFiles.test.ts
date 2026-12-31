import { describe, expect, it } from "vitest";
import { OPERATOR_ID } from "../../platform/tenant";
import { buildUserUploadPath } from "../../storage/bunny";
import { isUploadOfSubmit, parseOrderPhoto } from "../orderFiles";

const SUBMIT = "a".repeat(24);
const OTHER = "b".repeat(24);
const path = (scopeKey: string, filename = "Dach Süd.jpg") =>
  `/${buildUserUploadPath({ companyId: OPERATOR_ID, area: "dashboard", scopeKey, filename })}`;

describe("parseOrderPhoto", () => {
  it("takes photos uploaded to this Anfrage or one of its steps", () => {
    for (const scope of [SUBMIT, `${SUBMIT}-${OTHER}`]) {
      const photo = parseOrderPhoto(
        { name: "Dach Süd.jpg", type: "image/jpeg", filePath: path(scope) },
        SUBMIT
      );
      expect(photo).toMatchObject({ name: "Dach Süd.jpg" });
      expect(photo?.createdAt).toBeInstanceOf(Date);
    }
  });

  it("knows the folders of the other companies", () => {
    const filePath = buildUserUploadPath({
      companyId: OTHER,
      area: "dashboard",
      scopeKey: SUBMIT,
      filename: "Dach.jpg",
    });
    expect(filePath).toContain(OTHER);
    expect(isUploadOfSubmit(`/${filePath}`, SUBMIT)).toBe(true);
    expect(isUploadOfSubmit(`/${filePath}`, OTHER)).toBe(false);
  });

  it("refuses files of another Anfrage, other places and other kinds", () => {
    const refused = [
      path(OTHER),
      path(`${OTHER}-${SUBMIT}`),
      `/user-upload/funnel/${SUBMIT}/x.jpg`,
      `/user-upload/dashboard/${SUBMIT}/../${OTHER}/x.jpg`,
      `/user-upload/dashboard/${SUBMIT}/..`,
      "https://example.com/x.jpg",
    ];
    for (const filePath of refused) {
      expect(isUploadOfSubmit(filePath, SUBMIT)).toBe(false);
      expect(
        parseOrderPhoto({ name: "x.jpg", type: "image/jpeg", filePath }, SUBMIT)
      ).toBeNull();
    }
    expect(
      parseOrderPhoto(
        { name: "x.pdf", type: "application/pdf", filePath: path(SUBMIT) },
        SUBMIT
      )
    ).toBeNull();
  });
});
