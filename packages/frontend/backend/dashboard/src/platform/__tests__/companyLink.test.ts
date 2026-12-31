import { describe, expect, it } from "vitest";
import { companyInLink, linkedCompany, withCompany } from "../companyLink";

describe("a link that says which company it is about", () => {
  it("keeps everything else of the address", () => {
    const link = withCompany("/dashboard/submits/1?tab=chat#ende", "c1");
    expect(link).toBe("/dashboard/submits/1?tab=chat&firma=c1#ende");
    expect(companyInLink(link)).toEqual({
      company: "c1",
      path: "/dashboard/submits/1?tab=chat#ende",
    });
    expect(companyInLink("/dashboard")).toEqual({
      company: null,
      path: "/dashboard",
    });
    // A page never sees two of them.
    expect(withCompany(link, "c2")).toBe(
      "/dashboard/submits/1?tab=chat&firma=c2#ende"
    );
  });

  it("never leads to another site", () => {
    for (const path of ["https://example.com/x", "//example.com/x"]) {
      expect(withCompany(path, "c1")).toBe("/x?firma=c1");
    }
  });

  it("finds the company by id or address, only among the person's own", () => {
    const companies = [{ id: "operator" }, { id: "c1", slug: "muster" }];
    expect(linkedCompany("muster", companies)?.id).toBe("c1");
    expect(linkedCompany("c1", companies)?.id).toBe("c1");
    expect(linkedCompany("andere", companies)).toBeNull();
  });
});
