import { describe, expect, it } from "vitest";
import {
  DEFAULT_SUBMIT_LIST_FILTERS,
  buildServiceFacets,
  filterSubmits,
  getProjectServices,
  getPeriod,
  getSubmitCreatedAt,
  getSubmitFormInputValueByUid,
  getSubmitServices,
  getSubmitStatusFilterKey,
  getSubmitStatusView,
  hasActiveSubmitFilters,
  NO_CURRENT_STEP_LABEL,
  matchesSubmitSearch,
  normalizeSearchText,
  parseStoredSubmitFilters,
  type SubmitListFilters,
} from "../submitFilters";

/** Local time, so the period tests do not depend on the machine's time zone. */
const at = (day: number, hour = 12, minute = 0, month = 3) =>
  new Date(2026, month - 1, day, hour, minute).toISOString();

const makeSubmit = (overrides: Record<string, any> = {}) => ({
  _id: "65a1b2c3d4e5f60718293a4b",
  title: "",
  emailAddress: "konto@example.com",
  createdAt: at(10),
  status: {
    code: "default_status",
    message: "In Bearbeitung",
    color: "CornflowerBlue",
  },
  data: {
    "submit-x1": {
      title: "Geben Sie Ihre Kontaktdaten ein",
      form: {
        "submit-form-name-a": {
          uid: "submit-form-name",
          type: "text",
          selected: { inputValue: "Anna Müller" },
        },
        "submit-form-email-b": {
          uid: "submit-form-email",
          type: "email",
          selected: { inputValue: "anna@example.com" },
        },
        "submit-form-telephone-c": {
          uid: "submit-form-telephone",
          type: "tel",
          selected: { inputValue: "+43 676 1234567" },
        },
        "submit-form-textarea-d": {
          uid: "submit-form-textarea",
          type: "textarea",
          selected: { inputValue: "Bitte Rückruf wegen Wechselrichter" },
        },
        "submit-form-select-single-e": {
          uid: "submit-form-select-single",
          type: "select",
          selected: { selectedOptions: ["Google"] },
        },
      },
    },
    "project-address-x2": {
      title: "Projektadresse",
      form: {
        "address-a": {
          uid: "submit-form-textarea-address",
          type: "textarea",
          selected: { inputValue: "Hauptstraße 1, 2540 Bad Vöslau" },
        },
      },
    },
    "interested-montageuntergrund-x3": {
      title: "Montageuntergrund",
      form: {
        "dachtyp-a": {
          uid: "interested-products-dachtyp",
          type: "card-popup",
          selected: {
            selectedOptions: ["Trapez", "Ziegel", "Trapez", "", 7],
            selectedOptionsUid: ["trapez", "ziegel"],
          },
        },
      },
    },
    "interested-products-komponenten-x4": {
      title: "Komponenten",
      form: {
        "komponenten-a": {
          uid: "interested-products-komponenten-cards",
          type: "card-popup",
          selected: { selectedOptions: ["Paneele"] },
        },
      },
    },
  },
  ...overrides,
});

const filters = (overrides: Partial<SubmitListFilters> = {}) => ({
  ...DEFAULT_SUBMIT_LIST_FILTERS,
  ...overrides,
});

const serviceKey = (group: string, label: string) =>
  JSON.stringify([group, label]);

describe("getSubmitFormInputValueByUid", () => {
  it("finds a form value in any question and returns '' when it is missing", () => {
    const submit = makeSubmit();
    expect(
      getSubmitFormInputValueByUid(submit, "submit-form-textarea-address")
    ).toBe("Hauptstraße 1, 2540 Bad Vöslau");
    expect(getSubmitFormInputValueByUid(submit, "submit-form-name")).toBe(
      "Anna Müller"
    );
    expect(getSubmitFormInputValueByUid(submit, "unknown")).toBe("");
    expect(getSubmitFormInputValueByUid({}, "submit-form-name")).toBe("");
  });
});

describe("normalizeSearchText", () => {
  it("ignores case, accents, ß and extra spaces", () => {
    expect(normalizeSearchText("  Müller   STRASSE ")).toBe("muller strasse");
    expect(normalizeSearchText("Hauptstraße")).toBe("hauptstrasse");
    expect(normalizeSearchText(undefined)).toBe("");
  });
});

describe("matchesSubmitSearch", () => {
  const submit = makeSubmit({ title: "Halle Nord" });

  it("matches everything for an empty query", () => {
    expect(matchesSubmitSearch(submit, "")).toBe(true);
    expect(matchesSubmitSearch(submit, "   ")).toBe(true);
  });

  it("finds customers by name without typing accents", () => {
    expect(matchesSubmitSearch(submit, "muller")).toBe(true);
    expect(matchesSubmitSearch(submit, "MÜLLER")).toBe(true);
    expect(matchesSubmitSearch(submit, "Hauptstrasse")).toBe(true);
  });

  it("needs every word, which may come from different fields", () => {
    expect(matchesSubmitSearch(submit, "anna vöslau")).toBe(true);
    expect(matchesSubmitSearch(submit, "halle anna")).toBe(true);
    expect(matchesSubmitSearch(submit, "anna graz")).toBe(false);
  });

  it("searches e-mail addresses, the account e-mail and the id", () => {
    expect(matchesSubmitSearch(submit, "anna@example")).toBe(true);
    expect(matchesSubmitSearch(submit, "konto@example.com")).toBe(true);
    expect(matchesSubmitSearch(submit, "65a1b2c3")).toBe(true);
  });

  it("finds phone numbers in any notation", () => {
    expect(matchesSubmitSearch(submit, "0676 1234567")).toBe(true);
    expect(matchesSubmitSearch(submit, "0676/123")).toBe(true);
    expect(matchesSubmitSearch(submit, "+43 676 123")).toBe(true);
    expect(matchesSubmitSearch(submit, "0043676")).toBe(true);
    expect(matchesSubmitSearch(submit, "0699 1234")).toBe(false);
  });

  it("still finds digits in the address, e.g. a postal code", () => {
    expect(matchesSubmitSearch(submit, "2540")).toBe(true);
  });

  it("does not search the message or the marketing questions", () => {
    expect(matchesSubmitSearch(submit, "wechselrichter")).toBe(false);
    expect(matchesSubmitSearch(submit, "google")).toBe(false);
  });
});

describe("getSubmitServices", () => {
  it("lists the chosen options by question, without duplicates or contact selects", () => {
    expect(getSubmitServices(makeSubmit())).toEqual([
      {
        key: serviceKey("Montageuntergrund", "Trapez"),
        group: "Montageuntergrund",
        label: "Trapez",
      },
      {
        key: serviceKey("Montageuntergrund", "Ziegel"),
        group: "Montageuntergrund",
        label: "Ziegel",
      },
      {
        key: serviceKey("Komponenten", "Paneele"),
        group: "Komponenten",
        label: "Paneele",
      },
    ]);
  });

  it("falls back to the form title or the question key as group", () => {
    const submit = {
      data: {
        "old-products": {
          form: {
            a: {
              uid: "interested-products-checkbox",
              title: "Produkte",
              selected: { selectedOptions: ["Speicher"] },
            },
          },
        },
        "untitled-question": {
          form: { b: { uid: "x", selected: { selectedOptions: ["Wallbox"] } } },
        },
      },
    };
    expect(getSubmitServices(submit).map((service) => service.key)).toEqual([
      serviceKey("Produkte", "Speicher"),
      serviceKey("untitled-question", "Wallbox"),
    ]);
  });

  it("copes with missing or broken data", () => {
    expect(getSubmitServices({})).toEqual([]);
    expect(
      getSubmitServices({ data: { a: null, b: { form: { c: null } } } })
    ).toEqual([]);
  });
});

describe("buildServiceFacets", () => {
  it("counts each service once per inquiry and sorts groups and options", () => {
    const facets = buildServiceFacets([
      makeSubmit(),
      makeSubmit({ _id: "65a1b2c3d4e5f60718293a4c" }),
      { data: {} },
    ]);
    expect(facets).toEqual([
      {
        group: "Komponenten",
        options: [
          {
            key: serviceKey("Komponenten", "Paneele"),
            label: "Paneele",
            count: 2,
          },
        ],
      },
      {
        group: "Montageuntergrund",
        options: [
          {
            key: serviceKey("Montageuntergrund", "Trapez"),
            label: "Trapez",
            count: 2,
          },
          {
            key: serviceKey("Montageuntergrund", "Ziegel"),
            label: "Ziegel",
            count: 2,
          },
        ],
      },
    ]);
  });
});

describe("getSubmitCreatedAt", () => {
  it("uses createdAt and falls back to the time inside the MongoDB id", () => {
    expect(getSubmitCreatedAt({ createdAt: at(10) })?.toISOString()).toBe(
      at(10)
    );
    expect(
      getSubmitCreatedAt({ _id: "65a1b2c3d4e5f60718293a4b" })?.toISOString()
    ).toBe(new Date(0x65a1b2c3 * 1000).toISOString());
    expect(getSubmitCreatedAt({ createdAt: "kaputt", _id: "abc" })).toBeNull();
    expect(getSubmitCreatedAt(null)).toBeNull();
  });
});

describe("getPeriod", () => {
  it("is empty without dates and swaps dates entered the wrong way round", () => {
    expect(getPeriod("", "")).toBeNull();
    expect(getPeriod("kaputt", "")).toBeNull();
    const swapped = getPeriod("2026-03-12", "2026-03-10");
    expect(swapped?.start?.getDate()).toBe(10);
    expect(swapped?.end?.getDate()).toBe(13);
  });
});

describe("filterSubmits", () => {
  const offen = makeSubmit({
    _id: "000000000000000000000001",
    createdAt: at(9, 0, 0),
  });
  const fertig = makeSubmit({
    _id: "000000000000000000000002",
    createdAt: at(10, 23, 59),
    currentStepId: "64b7f0c2a1b2c3d4e5f60799",
    currentStep: {
      _id: "64b7f0c2a1b2c3d4e5f60799",
      title: "Abgeschlossen",
      status: { color: "green" },
    },
  });
  const ohneDatum = { _id: "kein-datum", title: "Altbestand" };
  const lateMarch = makeSubmit({
    _id: "000000000000000000000003",
    createdAt: at(11, 0, 0),
    data: {},
  });
  const all = [offen, fertig, ohneDatum, lateMarch];
  const ids = (list: any[]) => list.map((submit) => submit._id);

  it("returns everything without filters", () => {
    expect(filterSubmits(all, filters())).toEqual(all);
  });

  it("filters by status", () => {
    expect(
      ids(
        filterSubmits(
          all,
          filters({ status: getSubmitStatusFilterKey(fertig) })
        )
      )
    ).toEqual([fertig._id]);
    // Without a current step they are all "Kein Schritt aktiv" (the old
    // status of `offen` no longer counts).
    expect(
      ids(
        filterSubmits(
          all,
          filters({ status: getSubmitStatusFilterKey(ohneDatum) })
        )
      )
    ).toEqual([offen._id, ohneDatum._id, lateMarch._id]);
  });

  it("filters by service", () => {
    expect(
      ids(
        filterSubmits(
          all,
          filters({ service: serviceKey("Montageuntergrund", "Ziegel") })
        )
      )
    ).toEqual([offen._id, fertig._id]);
  });

  it("counts both days of the period in full, in local time", () => {
    expect(
      ids(filterSubmits(all, filters({ from: "2026-03-09", to: "2026-03-10" })))
    ).toEqual([offen._id, fertig._id]);
    expect(ids(filterSubmits(all, filters({ from: "2026-03-10" })))).toEqual([
      fertig._id,
      lateMarch._id,
    ]);
    expect(ids(filterSubmits(all, filters({ to: "2026-03-09" })))).toEqual([
      offen._id,
    ]);
  });

  it("combines all filters", () => {
    expect(
      ids(
        filterSubmits(
          all,
          filters({
            query: "anna",
            service: serviceKey("Komponenten", "Paneele"),
            from: "2026-03-10",
            to: "2026-03-10",
          })
        )
      )
    ).toEqual([fertig._id]);
  });
});

describe("hasActiveSubmitFilters", () => {
  it("is true as soon as one filter is set", () => {
    expect(hasActiveSubmitFilters(filters())).toBe(false);
    expect(hasActiveSubmitFilters(filters({ query: "  " }))).toBe(false);
    expect(hasActiveSubmitFilters(filters({ query: "anna" }))).toBe(true);
    expect(hasActiveSubmitFilters(filters({ status: "x" }))).toBe(true);
    expect(hasActiveSubmitFilters(filters({ service: "x" }))).toBe(true);
    expect(hasActiveSubmitFilters(filters({ to: "2026-03-01" }))).toBe(true);
  });
});

describe("parseStoredSubmitFilters", () => {
  it("falls back to the defaults for missing or broken values", () => {
    expect(parseStoredSubmitFilters(null)).toEqual(DEFAULT_SUBMIT_LIST_FILTERS);
    expect(parseStoredSubmitFilters("{kaputt")).toEqual(
      DEFAULT_SUBMIT_LIST_FILTERS
    );
    expect(parseStoredSubmitFilters("42")).toEqual(DEFAULT_SUBMIT_LIST_FILTERS);
    expect(
      parseStoredSubmitFilters(
        JSON.stringify({
          query: 5,
          status: "",
          service: null,
          from: "10.03.2026",
        })
      )
    ).toEqual(DEFAULT_SUBMIT_LIST_FILTERS);
  });

  it("keeps valid values and shortens very long searches", () => {
    const stored = {
      query: "x".repeat(500),
      status: "s",
      service: "l",
      from: "2026-03-01",
      own: "o",
      to: "2026-03-31",
    };
    expect(parseStoredSubmitFilters(JSON.stringify(stored))).toEqual({
      ...stored,
      query: "x".repeat(200),
    });
  });
});

describe("status = current step", () => {
  const withStep = (title: string, color?: string, extra = {}) =>
    makeSubmit({
      currentStepId: "64b7f0c2a1b2c3d4e5f60711",
      currentStep: {
        _id: "64b7f0c2a1b2c3d4e5f60711",
        title,
        status: color ? { color } : null,
      },
      ...extra,
    });

  it("shows the title of the current step, with its colour", () => {
    expect(getSubmitStatusView(withStep("Montage", "orange"))).toEqual({
      label: "Montage",
      color: "orange",
      source: "step",
    });
    expect(getSubmitStatusView(withStep("Montage")).color).toBe(
      "CornflowerBlue"
    );
  });

  it("without a current step: Kein Schritt aktiv, the old status is ignored", () => {
    const none = {
      label: NO_CURRENT_STEP_LABEL,
      color: "#9CA3AF",
      source: "none",
    };
    // makeSubmit carries an old free-text status ("In Bearbeitung").
    expect(getSubmitStatusView(makeSubmit())).toEqual(none);
    expect(getSubmitStatusView(makeSubmit({ status: undefined }))).toEqual(
      none
    );
    // The server sends no currentStep if the step is gone.
    expect(
      getSubmitStatusView(
        makeSubmit({
          currentStepId: "64b7f0c2a1b2c3d4e5f60711",
          currentStep: null,
        })
      )
    ).toEqual(none);
  });

  it("filters by the status as shown", () => {
    const montageA = withStep("Montage", "orange", { _id: "a1" });
    const montageB = withStep("Montage", "green", { _id: "a2" });
    const planung = withStep("Planung", undefined, { _id: "a3" });
    const alt = makeSubmit({ _id: "a4" });
    const ohne = makeSubmit({ _id: "a5", status: undefined });
    const all = [montageA, montageB, planung, alt, ohne];
    const ids = (list: any[]) => list.map((submit) => submit._id);

    // Same step title in two Anfragen: one filter entry.
    expect(getSubmitStatusFilterKey(montageA)).toBe(
      getSubmitStatusFilterKey(montageB)
    );
    expect(
      ids(
        filterSubmits(all, {
          ...DEFAULT_SUBMIT_LIST_FILTERS,
          status: getSubmitStatusFilterKey(montageA),
        })
      )
    ).toEqual(["a1", "a2"]);
    // An old free-text status counts as no current step.
    expect(getSubmitStatusFilterKey(alt)).toBe(getSubmitStatusFilterKey(ohne));
    expect(
      ids(
        filterSubmits(all, {
          ...DEFAULT_SUBMIT_LIST_FILTERS,
          status: getSubmitStatusFilterKey(ohne),
        })
      )
    ).toEqual(["a4", "a5"]);
  });
});

describe("„Leistungen“ of the project", () => {
  const offered = [
    { key: "pv", name: "Photovoltaik" },
    { key: "klima", name: "Klima und Lüftung" },
  ];
  const old = makeSubmit();
  const cooling = makeSubmit({
    services: [{ key: "klima", name: "Klimaanlage" }],
  });
  const gone = makeSubmit({ services: [{ key: "pool", name: "Pool" }] });
  const servicesOf = (submit: any) =>
    getProjectServices(submit, offered, "Leistung");

  it("are one filter, and a project without any counts as Photovoltaik", () => {
    expect(buildServiceFacets([old, cooling, gone], servicesOf)).toEqual([
      {
        group: "Leistung",
        options: expect.arrayContaining([
          expect.objectContaining({ label: "Photovoltaik", count: 1 }),
          expect.objectContaining({ label: "Klima und Lüftung", count: 1 }),
          expect.objectContaining({ label: "Pool", count: 1 }),
        ]),
      },
    ]);
    expect(
      filterSubmits(
        [old, cooling, gone],
        {
          ...DEFAULT_SUBMIT_LIST_FILTERS,
          service: servicesOf(cooling)[0].key,
        },
        servicesOf
      )
    ).toEqual([cooling]);
  });

  it("are found by the search", () => {
    expect(matchesSubmitSearch(cooling, "klimaanlage")).toBe(true);
    expect(matchesSubmitSearch(old, "klimaanlage")).toBe(false);
  });
});
