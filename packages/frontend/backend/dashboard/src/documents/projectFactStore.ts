/** Collects what an Anfrage knows, for the papers. Server only. */
import { isValidObjectId } from "mongoose";
import Booking from "../db/models/booking";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import Team from "../db/models/team";
import { readMaterialList } from "../material/materialListStore";
import type { StepTask } from "../orders/stepTasks";
import { readExtraServices, readWorkTimes } from "../orders/workStore";
import {
  isPlant,
  measureOf,
  measureText,
  requirementsFor,
} from "../services/ofProject";
import { REQUIREMENT_KINDS } from "../services/definition";
import {
  chosenServices,
  type ProjectOfServices,
  valuesOfProject,
} from "../services/serviceStore";
import type { ServiceFacts } from "./serviceSheets";
import { loadCompany } from "../platform/companyStore";
import { activeAreas, areaKwp, sizeOf } from "../pvConfigurator/energy";
import { planRows, pvFormats, Translate } from "../pvConfigurator/summary";
import { extractSubmitFields } from "../scheduling/submitFields";
import { configuratorPayloadsOf } from "../submits/submitSources";
import { submitScopeOf } from "../templates/templateMatching";
import { answersText } from "./answersText";
import type { ProjectFacts } from "./prefill";

/** Facts for the fields, and text that only Claude reads. */
export interface ProjectKnowledge {
  facts: ProjectFacts;
  /** Answers, PV plan and note of the office; may contain contact data. */
  answers: string;
}

/** What the project says about its „Leistungen“; [] for Photovoltaik alone. */
async function readWorks(submit: ProjectOfServices): Promise<ServiceFacts[]> {
  const chosen = await chosenServices(submit);
  if (chosen.every(isPlant)) return [];
  const values = await valuesOfProject(submit);
  return chosen.map((service) => {
    const measured = measureOf(service, submit, values);
    const size = measured ? measureText(measured) : "";
    return {
      key: service.key,
      name: service.name,
      origin: service.origin,
      size: size && measured?.label ? `${measured.label}: ${size}` : size,
      proof: requirementsFor({ services: [service], values })
        .filter(({ from }) => from === "crew")
        .map(({ kind, title }) => `${REQUIREMENT_KINDS[kind]}: ${title}`),
    };
  });
}

/** `translate`: texts of the PV-Konfigurator („LandingPage.PvConfigurator“). */
export async function readProject(
  submitId: string,
  translate: Translate
): Promise<ProjectKnowledge | null> {
  const [submit, booking, steps, material, services, times, company] =
    await Promise.all([
      Submit.findById(
        submitId,
        "title data manual emailAddress services"
      ).lean<{
        _id: unknown;
        services?: unknown;
        title?: string;
        data?: unknown;
        manual?: { note?: string } | null;
        emailAddress?: string;
      }>(),
      Booking.findOne({ inquiryId: submitId, status: "confirmed" })
        .sort({ startDate: -1 })
        .lean<{
          startDate: string;
          endDate: string;
          teamIds?: unknown[];
          assignments?: { teamId: unknown; labels?: string[] }[];
        }>(),
      Step.find({ submitId }, "tasks")
        .sort({ order: 1 })
        .lean<{ tasks?: StepTask[] }[]>(),
      readMaterialList(submitId),
      readExtraServices(submitId),
      readWorkTimes(submitId),
      loadCompany(),
    ]);
  if (!submit) return null;
  const works = await readWorks(submit);

  const teamIds = (booking?.teamIds ?? []).map(String).filter(isValidObjectId);
  const teams = teamIds.length
    ? await Team.find({ _id: { $in: teamIds } }, "name").lean<
        { _id: unknown; name: string }[]
      >()
    : [];
  // Without the title: it stands in for a missing name, but it is none.
  const fields = extractSubmitFields({ ...submit, title: "" });
  const plan = configuratorPayloadsOf(submit.data).find(
    (entry) => entry.kind === "pv"
  )?.payload;
  const rows = plan ? planRows(plan, translate, pvFormats("at-AT")) : [];
  const roofs = (plan?.areas ?? []).flatMap((area, index) => {
    const row = rows.find(({ key }) => key === `area-${index + 1}`);
    if (!plan || !row || !activeAreas(plan).includes(area)) return [];
    return [
      {
        text: row.value,
        tilt: area.tilt,
        covering: area.covering ? translate(`coverings.${area.covering}`) : "",
        modules:
          area.mode === "modules" && areaKwp(area) > 0
            ? { count: area.moduleCount, wp: area.moduleWp }
            : null,
      },
    ];
  });

  return {
    facts: {
      title: submit.title ?? "",
      customerName: fields.customerName,
      phone: fields.phone,
      address: fields.address,
      company: { name: company.name, phone: company.phone },
      appointment: booking
        ? { from: booking.startDate, to: booking.endDate }
        : null,
      teams: teamIds.flatMap((id) => {
        const team = teams.find((other) => String(other._id) === id);
        const labels = (booking?.assignments ?? [])
          .filter((assignment) => String(assignment.teamId) === id)
          .flatMap((assignment) => assignment.labels ?? []);
        return team ? [{ name: team.name, labels }] : [];
      }),
      kwp: plan ? sizeOf(plan).kwp : fields.kWp,
      roofs,
      scope: submitScopeOf(submit),
      material,
      tasks: steps.flatMap((step) =>
        [...(step.tasks ?? [])]
          .sort((a, b) => a.order - b.order)
          .map(({ title, done }) => ({ title, done }))
      ),
      services,
      times,
      ...(works.length ? { works } : {}),
    },
    answers: [
      answersText(submit.data),
      ...rows.map(({ label, value }) => `${label}: ${value}`),
      submit.manual?.note ? `Notiz vom Büro: ${submit.manual.note}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

/** Name, address and title for the cover of the Abschlussmappe. */
export async function readRecipient(
  submitId: string
): Promise<Pick<ProjectFacts, "title" | "customerName" | "address">> {
  const submit = await Submit.findById(
    submitId,
    "title data manual emailAddress"
  ).lean<{ title?: string }>();
  const { customerName, address } = extractSubmitFields({
    ...submit,
    title: "",
  });
  return { title: submit?.title ?? "", customerName, address };
}
