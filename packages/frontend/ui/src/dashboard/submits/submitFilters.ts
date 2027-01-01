/**
 * Search and filters for the inquiry list ("Alle Anfragen"): status, customer,
 * service ("Leistung") and period. Pure functions over the stored funnel
 * answers, so they work for old and new funnel configurations alike and can be
 * tested without React. Anfragen entered by hand („Neue Anfrage“) keep the
 * same details in `submit.manual`; the helpers read them there.
 */
import {
  MANUAL_SERVICE_GROUP,
  manualContactValue,
  manualServices,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import {
  serviceKeysOf,
  servicesOf,
} from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import { isDoneStatusLabel } from "@com.synergy/frontend-backend-dashboard/closing/doneLabel";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

export type SubmitListFilters = {
  /** Free text: project title, customer name, e-mail, phone, address, id. */
  query: string;
  /** "all" or a key from getSubmitStatusFilterKey (the status as shown). */
  status: string;
  /** "all" or a key from getSubmitServices. */
  service: string;
  /** "all" or a key from getOwnFieldValues. */
  own: string;
  /** "" or YYYY-MM-DD, first day of the period (inclusive). */
  from: string;
  /** "" or YYYY-MM-DD, last day of the period (inclusive). */
  to: string;
};

export const DEFAULT_SUBMIT_LIST_FILTERS: SubmitListFilters = {
  query: "",
  status: "all",
  service: "all",
  own: "all",
  from: "",
  to: "",
};

const MAX_QUERY_LENGTH = 200;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

/**
 * Look up a form's input value by its form uid across all questions of a
 * submit. The address form (`submit-form-textarea-address`) used to live under
 * the `interested-products` question but was moved to its own
 * `project-address` question. Searching by form uid (which is unchanged) makes
 * both the old and the new submit configs resolve correctly. Without an
 * answer, an Anfrage entered by hand gives what the office typed.
 */
export const getSubmitFormInputValueByUid = (
  item: any,
  formUid: string
): string => {
  const questions = Object.values(
    (item?.data ?? {}) as Record<string, { form?: Record<string, any> }>
  );

  for (const question of questions) {
    const form = Object.values(
      (question?.form ?? {}) as Record<
        string,
        { uid?: string; selected?: { inputValue?: string } }
      >
    ).find((formEntry) => formEntry?.uid === formUid);

    if (form?.selected?.inputValue) {
      return form.selected.inputValue;
    }
  }

  return manualContactValue(item, formUid);
};

/** Shown when an Anfrage has no current step (e.g. a new one). */
export const NO_CURRENT_STEP_LABEL = "Kein Schritt aktiv";
const STEP_STATUS_COLOR = "CornflowerBlue";
const NO_STATUS_COLOR = "#9CA3AF";

export type SubmitStatusView = {
  /** Shown as the status of the Anfrage. */
  label: string;
  color: string;
  /** "step": the current step; "none": no current step. */
  source: "step" | "none";
};

/**
 * The current step of an Anfrage as the project page shows it:
 * the title of the step (colour from the step's own status, if
 * set), else "Kein Schritt aktiv". The server adds the current step as
 * `currentStep` (only a step of this very Anfrage that still exists). The
 * old free-text `status` some Anfragen still carry is ignored.
 */
export const getSubmitStepView = (item: any): SubmitStatusView => {
  const step = item?.currentStep;
  const title = typeof step?.title === "string" ? step.title.trim() : "";
  if (title) {
    return {
      label: title,
      color: step?.status?.color || STEP_STATUS_COLOR,
      source: "step",
    };
  }
  return {
    label: NO_CURRENT_STEP_LABEL,
    color: NO_STATUS_COLOR,
    source: "none",
  };
};

/** The words for the status: ours, or the title of the step as it is. */
export const statusLabel = (
  { label, source }: Pick<SubmitStatusView, "label" | "source">,
  t: Translate
): string =>
  source === "none" || label === CLOSED_VIEW.label ? t(label) : label;

/** Closed by the office, at whatever step the project was. */
const CLOSED_VIEW: SubmitStatusView = {
  label: "Abgeschlossen",
  color: NO_STATUS_COLOR,
  source: "step",
};

/**
 * The status of an Anfrage as the overview shows it: its current step. A
 * project the office closed earlier is not at that step any more; only a step
 * that says itself that the work is over („Storniert“) says more.
 */
export const getSubmitStatusView = (item: any): SubmitStatusView => {
  const step = getSubmitStepView(item);
  return item?.isClosed && !isDoneStatusLabel(step.label) ? CLOSED_VIEW : step;
};

/**
 * Filter key of the status as shown: Anfragen whose current steps have the
 * same title are one entry in the filter.
 */
export const getSubmitStatusFilterKey = (item: any): string =>
  JSON.stringify(["status", getSubmitStatusView(item).label]);

/** Lower case, without accents and with "ß" as "ss", so "muller" finds "Müller". */
export const normalizeSearchText = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/\s+/g, " ")
    .trim();

const digitsOnly = (value: string): string => value.replace(/\D/g, "");

/**
 * Digits of a phone number query without the Austrian country code and the
 * leading zero: "+43 676 12", "0043 676 12" and "0676/12" all become "67612",
 * which is then looked for anywhere in the stored number's digits.
 */
const phoneQueryDigits = (query: string): string =>
  digitsOnly(query.trim().replace(/^(?:\+|00)43/, "")).replace(/^0+/, "");

const CUSTOMER_FORM_UIDS = [
  "submit-form-name",
  "submit-form-email",
  "submit-form-telephone",
  "submit-form-textarea-address",
];

const getSearchHaystack = (submit: any): string =>
  normalizeSearchText(
    [
      ...servicesOf(submit).map(({ name }) => name),
      submit?.title,
      submit?.emailAddress,
      submit?._id,
      submit?.own?.search,
      ...CUSTOMER_FORM_UIDS.map((uid) =>
        getSubmitFormInputValueByUid(submit, uid)
      ),
    ]
      .filter(Boolean)
      .join(" ")
  );

/**
 * Every word of the query must occur somewhere in the inquiry. A query that
 * only consists of phone characters is compared digit by digit, so spaces,
 * slashes and the country code do not matter.
 */
export const matchesSubmitSearch = (submit: any, query: string): boolean => {
  const trimmed = query.trim();
  if (!trimmed) return true;

  if (/^[\d\s+/().-]+$/.test(trimmed) && digitsOnly(trimmed).length >= 3) {
    const wanted = phoneQueryDigits(trimmed);
    const phone = digitsOnly(
      getSubmitFormInputValueByUid(submit, "submit-form-telephone")
    );
    if (wanted && phone.includes(wanted)) return true;
  }

  const haystack = getSearchHaystack(submit);
  return normalizeSearchText(trimmed)
    .split(" ")
    .every((term) => haystack.includes(term));
};

export type SubmitService = {
  /** Stable filter key: question title and option title. */
  key: string;
  /** Question the option belongs to, e.g. "Montageuntergrund". */
  group: string;
  /** Chosen option, e.g. "Trapez". */
  label: string;
};

/**
 * The options a customer picked in the funnel (cards, checkboxes, selects),
 * grouped by question. Contact-form selects such as "Wie haben Sie von uns
 * erfahren?" are not services and are left out. The services of an Anfrage
 * entered by hand count as answers to "Komponenten", so the filter finds
 * both kinds alike.
 */
export const getSubmitServices = (submit: any): SubmitService[] => {
  const services: SubmitService[] = [];
  const seen = new Set<string>();

  for (const [questionKey, question] of Object.entries(
    (submit?.data ?? {}) as Record<string, any>
  )) {
    if (!question || typeof question !== "object") continue;

    for (const form of Object.values(
      (question.form ?? {}) as Record<string, any>
    )) {
      if (!form || typeof form !== "object") continue;
      if (typeof form.uid === "string" && form.uid.startsWith("submit-form-"))
        continue;

      const selectedOptions = form.selected?.selectedOptions;
      if (!Array.isArray(selectedOptions)) continue;

      const group = String(
        question.title ||
          form.title ||
          form.selected?.questionTitle ||
          questionKey
      ).trim();

      for (const option of selectedOptions) {
        if (typeof option !== "string" || !option.trim()) continue;
        const label = option.trim();
        const key = JSON.stringify([group, label]);
        if (seen.has(key)) continue;
        seen.add(key);
        services.push({ key, group, label });
      }
    }
  }

  for (const label of manualServices(submit)) {
    const key = JSON.stringify([MANUAL_SERVICE_GROUP, label.trim()]);
    if (seen.has(key)) continue;
    seen.add(key);
    services.push({ key, group: MANUAL_SERVICE_GROUP, label: label.trim() });
  }

  return services;
};

/**
 * „Leistungen“ of the project (services/definition.ts) as entries of the same
 * filter, before the answers. `offered`: what the company has; without a
 * choice a project counts like everywhere else (`serviceKeysOf`).
 */
export const getProjectServices = (
  submit: any,
  offered: readonly { key: string; name: string }[],
  group: string
): SubmitService[] =>
  serviceKeysOf(submit, offered).map((key) => ({
    key: JSON.stringify(["service", key]),
    group,
    label:
      offered.find((service) => service.key === key)?.name ??
      servicesOf(submit).find((service) => service.key === key)?.name ??
      key,
  }));

export type ServiceFacetGroup = {
  group: string;
  options: { key: string; label: string; count: number }[];
};

/** Values of own fields the company wants as a filter (sent by the server). */
export const getOwnFieldValues = (submit: any): SubmitService[] =>
  (submit?.own?.filter ?? []).map(
    ({ id, group, label }: { id: string; group: string; label: string }) => ({
      key: id,
      group,
      label,
    })
  );

/** All services that occur in the list, with the number of inquiries each. */
export const buildServiceFacets = (
  submits: any[],
  valuesOf: (submit: any) => SubmitService[] = getSubmitServices
): ServiceFacetGroup[] => {
  const groups = new Map<
    string,
    Map<string, { key: string; label: string; count: number }>
  >();

  for (const submit of submits) {
    for (const service of valuesOf(submit)) {
      const options = groups.get(service.group) ?? new Map();
      groups.set(service.group, options);
      const existing = options.get(service.key);
      if (existing) existing.count += 1;
      else
        options.set(service.key, {
          key: service.key,
          label: service.label,
          count: 1,
        });
    }
  }

  return Array.from(groups.entries())
    .map(([group, options]) => ({
      group,
      options: Array.from(options.values()).sort((a, b) =>
        a.label.localeCompare(b.label, "de")
      ),
    }))
    .sort((a, b) => a.group.localeCompare(b.group, "de"));
};

/**
 * When the inquiry came in. Older documents without `createdAt` fall back to
 * the creation time stored in the MongoDB id.
 */
export const getSubmitCreatedAt = (submit: any): Date | null => {
  if (submit?.createdAt) {
    const date = new Date(submit.createdAt);
    if (!Number.isNaN(date.getTime())) return date;
  }

  const id = String(submit?._id ?? "");
  if (OBJECT_ID_PATTERN.test(id)) {
    return new Date(parseInt(id.slice(0, 8), 16) * 1000);
  }

  return null;
};

/** Local midnight of a YYYY-MM-DD day, shifted by whole days. */
const startOfDay = (value: string, offsetDays = 0): Date | null => {
  const match = DAY_PATTERN.exec(value);
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + offsetDays
  );
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * The period as [start, end) in local time. Both days count in full; if they
 * were entered the wrong way round, they are swapped.
 */
export const getPeriod = (
  from: string,
  to: string
): { start: Date | null; end: Date | null } | null => {
  let first = from;
  let last = to;
  if (first && last && first > last) [first, last] = [last, first];

  const start = first ? startOfDay(first) : null;
  const end = last ? startOfDay(last, 1) : null;
  return start || end ? { start, end } : null;
};

export const hasActiveSubmitFilters = (filters: SubmitListFilters): boolean =>
  filters.query.trim() !== "" ||
  filters.status !== "all" ||
  filters.service !== "all" ||
  filters.own !== "all" ||
  getPeriod(filters.from, filters.to) !== null;

export const filterSubmits = <T>(
  submits: T[],
  filters: SubmitListFilters,
  servicesOfSubmit: (submit: any) => SubmitService[] = getSubmitServices
): T[] => {
  const period = getPeriod(filters.from, filters.to);

  return submits.filter((submit) => {
    if (
      filters.status !== "all" &&
      getSubmitStatusFilterKey(submit) !== filters.status
    )
      return false;

    if (
      filters.service !== "all" &&
      !servicesOfSubmit(submit).some(
        (service) => service.key === filters.service
      )
    )
      return false;

    if (
      filters.own !== "all" &&
      !getOwnFieldValues(submit).some(({ key }) => key === filters.own)
    )
      return false;

    if (period) {
      const createdAt = getSubmitCreatedAt(submit);
      if (!createdAt) return false;
      if (period.start && createdAt < period.start) return false;
      if (period.end && createdAt >= period.end) return false;
    }

    return matchesSubmitSearch(submit, filters.query);
  });
};

/**
 * Filters kept in the browser tab, so they survive opening an inquiry and
 * coming back. Anything unexpected falls back to the defaults.
 */
export const parseStoredSubmitFilters = (
  raw: string | null | undefined
): SubmitListFilters => {
  if (!raw) return DEFAULT_SUBMIT_LIST_FILTERS;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_SUBMIT_LIST_FILTERS;
  }
  if (!parsed || typeof parsed !== "object") return DEFAULT_SUBMIT_LIST_FILTERS;

  const value = parsed as Record<string, unknown>;
  const text = (key: keyof SubmitListFilters, fallback: string) =>
    typeof value[key] === "string" ? (value[key] as string) : fallback;
  const day = (key: "from" | "to") => {
    const candidate = text(key, "");
    return DAY_PATTERN.test(candidate) ? candidate : "";
  };

  return {
    query: text("query", "").slice(0, MAX_QUERY_LENGTH),
    status: text("status", "all") || "all",
    service: text("service", "all") || "all",
    own: text("own", "all") || "all",
    from: day("from"),
    to: day("to"),
  };
};
