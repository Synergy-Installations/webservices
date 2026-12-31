/** Puts offer, work and decisions of an Anfrage together. Server only. */
import type { ListedMaterial } from "../material/materialListStore";
import { readMaterialList } from "../material/materialListStore";
import { loadPricedArticles } from "../material/articleStore";
import { loadCalculationValues } from "../offers/calculationValuesStore";
import type { Offer } from "../offers/offer";
import { acceptedOffer } from "../offers/offerStore";
import type { ExtraService } from "../orders/extraServices";
import {
  readExtraServices,
  readWorkTimes,
  workSummary,
} from "../orders/workStore";
import type { WorkSummary } from "../orders/workSummary";
import { personHours, roundHours } from "../orders/workTime";
import { countOpenTasks } from "../daily/taskStore";
import { ClosingFacts } from "./closing";
import { readClosing, StoredClosing } from "./closingStore";
import {
  comparisonTotals,
  compareWithOffer,
  ComparisonRow,
  DecidedRow,
  withDecisions,
} from "./comparison";
import { postCalculation, PostCalculation } from "./postCalculation";
import { paperSummary } from "../documents/paperStore";

export async function loadClosingFacts(
  submitId: string
): Promise<ClosingFacts> {
  const [work, papers, moreOpen] = await Promise.all([
    workSummary(submitId),
    paperSummary(submitId),
    // „Alle Aufgaben“: those of the Anfrage that belong to no step.
    countOpenTasks(submitId),
  ]);
  return {
    tasks: {
      ...work.tasks,
      open: work.tasks.open + moreOpen,
      total: work.tasks.total + moreOpen,
    },
    extraServices: work.extraServices,
    isReportReleased: papers.isReportReleased,
    isHandoverReleased: papers.isHandoverReleased,
  };
}

export interface Comparison {
  offer: Offer | null;
  work: WorkSummary;
  rows: DecidedRow[];
}

const sum = (values: number[]): number | null =>
  values.length
    ? roundHours(values.reduce((all, value) => all + value, 0))
    : null;

async function rowsOf(
  submitId: string,
  offer: Offer | null
): Promise<ComparisonRow[]> {
  const [material, services, times]: [
    ListedMaterial[],
    ExtraService[],
    Awaited<ReturnType<typeof readWorkTimes>>,
  ] = await Promise.all([
    readMaterialList(submitId),
    readExtraServices(submitId),
    readWorkTimes(submitId),
  ]);
  return compareWithOffer(offer?.content.lines ?? [], {
    material,
    services,
    hours: sum(times.map(personHours)),
    km: sum(times.map(({ km }) => km)),
  });
}

/** The accepted offer against the work, with what the office decided. */
export async function loadComparison(
  submitId: string,
  closing?: StoredClosing
): Promise<Comparison> {
  const [offer, work, { decisions }] = await Promise.all([
    acceptedOffer(submitId),
    workSummary(submitId),
    closing ?? readClosing(submitId),
  ]);
  const rows = await rowsOf(submitId, offer);
  return { offer, work, rows: withDecisions(rows, decisions) };
}

/** null without an accepted offer: there is no price to compare with. */
export async function loadPostCalculation({
  offer,
  work,
  rows,
}: Comparison): Promise<PostCalculation | null> {
  if (!offer) return null;
  const articleIds = work.material.installed.flatMap(({ articleId }) =>
    articleId ? [articleId] : []
  );
  const [values, articles] = await Promise.all([
    loadCalculationValues(),
    articleIds.length ? loadPricedArticles(articleIds) : [],
  ]);
  return postCalculation({
    content: offer.content,
    billedCents: comparisonTotals(rows).billedCents,
    work,
    values,
    articlePrices: new Map(
      articles.flatMap(({ _id, price }) => (price ? [[_id, price]] : []))
    ),
  });
}
