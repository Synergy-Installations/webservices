import { describe, expect, it } from "vitest";
import {
  DEFAULT_SUBMIT_LIST_FILTERS,
  buildServiceFacets,
  filterSubmits,
  getSubmitFormInputValueByUid,
  getSubmitServices,
  matchesSubmitSearch,
} from "../submitFilters";
import {
  manualDetailRows,
  manualOriginText,
  manualSubmitErrorText,
  manualSubmitFieldErrors,
  newSubmitStepsHint,
  emailChangeText,
  manualSaveErrorText,
} from "../manualSubmitDisplay";

/** As the server stores „Neue Anfrage“. */
const manualSubmit = {
  _id: "65a1b2c3d4e5f60718293a4b",
  title: "PV Neubau",
  emailAddress: "anna@example.com",
  createdAt: "2026-12-10T11:00:00.000Z",
  data: {},
  manual: {
    firstName: "Anna",
    lastName: "Müller",
    phone: "+43 676 1234567",
    address: "Beispielweg 1\n4040 Linz",
    services: ["Speicher", "Wallbox"],
    note: "Ruft am Montag an.",
    source: "phone",
    createdBy: { userId: "user_1", dbUserId: "db1", name: "Max Büro" },
  },
};

/** The same wish, answered in the funnel. */
const funnelSubmit = {
  _id: "65a1b2c3d4e5f60718293a4c",
  title: "",
  emailAddress: "kunde@example.com",
  createdAt: "2026-12-08T11:00:00.000Z",
  data: {
    k: {
      title: "Komponenten",
      form: {
        cards: {
          uid: "interested-products-komponenten-cards",
          selected: { selectedOptions: ["Speicher"] },
        },
      },
    },
  },
};

describe("Anfragen entered by hand in the overview", () => {
  it("show name and phone like the answers of the funnel", () => {
    expect(getSubmitFormInputValueByUid(manualSubmit, "submit-form-name")).toBe(
      "Anna Müller"
    );
    expect(
      getSubmitFormInputValueByUid(manualSubmit, "submit-form-telephone")
    ).toBe("+43 676 1234567");
    expect(getSubmitFormInputValueByUid(funnelSubmit, "submit-form-name")).toBe(
      ""
    );
  });

  it("are found by name, phone, address, e-mail and project name", () => {
    for (const query of [
      "muller",
      "0676 123",
      "linz",
      "anna@example",
      "neubau müller",
    ]) {
      expect(matchesSubmitSearch(manualSubmit, query)).toBe(true);
    }
    expect(matchesSubmitSearch(manualSubmit, "wien")).toBe(false);
  });

  it("share the Leistung filter with the funnel", () => {
    expect(getSubmitServices(manualSubmit).map(({ label }) => label)).toEqual([
      "Speicher",
      "Wallbox",
    ]);
    expect(buildServiceFacets([manualSubmit, funnelSubmit])).toEqual([
      {
        group: "Komponenten",
        options: [
          expect.objectContaining({ label: "Speicher", count: 2 }),
          expect.objectContaining({ label: "Wallbox", count: 1 }),
        ],
      },
    ]);
    const [storage] = getSubmitServices(funnelSubmit);
    expect(
      filterSubmits([manualSubmit, funnelSubmit], {
        ...DEFAULT_SUBMIT_LIST_FILTERS,
        service: storage.key,
      })
    ).toEqual([manualSubmit, funnelSubmit]);
  });
});

describe("newSubmitStepsHint", () => {
  it("says how many steps the chosen components get", () => {
    // With panels there is a planning step; a single device needs none.
    expect(newSubmitStepsHint(["Paneele", "Speicher", "Wallbox"])).toBe(
      "Passend zu den Komponenten werden gleich 9 Schritte mit angelegt. Sie können sie danach ändern."
    );
    expect(newSubmitStepsHint(["Notstrom"])).toContain("gleich 8 Schritte");
  });

  it("says when the office chooses afterwards", () => {
    expect(newSubmitStepsHint([])).toBe(
      "Die Schritte wählen Sie danach aus der Vorlage."
    );
  });
});

describe("manualDetailRows", () => {
  it("lists what was entered, without empty fields", () => {
    expect(manualDetailRows(manualSubmit)).toEqual([
      { label: "Name", value: "Anna Müller" },
      { label: "E-Mail", value: "anna@example.com" },
      { label: "Telefon", value: "+43 676 1234567" },
      { label: "Adresse", value: "Beispielweg 1\n4040 Linz" },
      { label: "Leistungen", value: "Speicher, Wallbox" },
      { label: "Notiz", value: "Ruft am Montag an." },
    ]);
    expect(manualDetailRows({ manual: { source: "other" } })).toEqual([]);
  });

  it("is nothing for Anfragen from the funnel", () => {
    expect(manualDetailRows(funnelSubmit)).toBeNull();
    expect(manualDetailRows(undefined)).toBeNull();
  });
});

describe("manualOriginText", () => {
  it("says how, by whom and when", () => {
    expect(manualOriginText(manualSubmit)).toBe(
      "Von Hand angelegt (Telefon) von Max Büro am 10.12.2026"
    );
    expect(manualOriginText({ manual: {} })).toBe("Von Hand angelegt");
    expect(manualOriginText(funnelSubmit)).toBe("");
  });
});

describe("errors of „Anlegen“", () => {
  it("shows the server's text for wrong input, else what to do", () => {
    expect(
      manualSubmitErrorText({
        status: 400,
        data: { error: "Bitte eine gültige Telefonnummer eingeben." },
      })
    ).toBe("Bitte eine gültige Telefonnummer eingeben.");
    expect(
      manualSubmitErrorText({
        status: 400,
        data: { error: "Invalid request" },
      })
    ).toBe("Bitte die Eingaben prüfen.");
    expect(manualSubmitErrorText({ status: 403 })).toBe(
      "Anfragen anlegen dürfen nur Admins und wer Projekte anlegen darf."
    );
    for (const error of [{ status: 500 }, { status: "FETCH_ERROR" }, null]) {
      expect(manualSubmitErrorText(error)).toBe(
        "Die Anfrage konnte nicht angelegt werden. Bitte noch einmal versuchen."
      );
    }
  });

  it("reads the errors per field", () => {
    expect(
      manualSubmitFieldErrors({
        status: 400,
        data: { fields: { phone: "Bitte prüfen.", email: 1 } },
      })
    ).toEqual({ phone: "Bitte prüfen." });
    expect(manualSubmitFieldErrors({ status: 500 })).toEqual({});
    expect(manualSubmitFieldErrors(null)).toEqual({});
  });
});

describe("emailChangeText", () => {
  it("says who sees the Anfrage from now on, and who does not", () => {
    expect(emailChangeText("alt@example.com", " neu@example.com ")).toBe(
      "Künftig sieht neu@example.com diese Anfrage, alt@example.com nicht mehr."
    );
    expect(emailChangeText("", "neu@example.com")).toBe(
      "Künftig sieht neu@example.com diese Anfrage."
    );
    expect(emailChangeText("alt@example.com", "")).toBe(
      "Künftig sieht alt@example.com diese Anfrage nicht mehr."
    );
  });
});

describe("manualSaveErrorText", () => {
  it("shows the reason of the server, else that nothing is lost", () => {
    expect(
      manualSaveErrorText({ status: 403, data: { error: "Nur Admins." } })
    ).toBe("Nur Admins.");
    for (const error of [undefined, { status: 500, data: { error: "x" } }]) {
      expect(manualSaveErrorText(error)).toMatch(/stehen noch hier/);
    }
  });
});
