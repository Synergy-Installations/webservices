import { NextRequest } from "next/server";
import {
  type AccessContext,
  canManageOffers,
  canSeePrices,
  canViewMontageCalendar,
  type OrderRole,
} from "@com.synergy/frontend-backend-dashboard/access";
import { FEATURE_OF_ROLE } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/roles";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import {
  featureConfig,
  isFeatureOn,
  loadFeatures,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  type FeatureKey,
  featuresFor,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  chaptersFor,
  stepsOf,
  type TourProject,
  type TourViewer,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import {
  type ChapterOutline,
  isDue,
  newChapters,
  type TourState,
} from "@com.synergy/frontend-backend-dashboard/tour/state";
import type { Tour } from "@com.synergy/frontend-backend-dashboard/tour/tour";
import {
  ownTour,
  sampleForTour,
  takeQuestion,
} from "@com.synergy/frontend-backend-dashboard/tour/store";
import { roleOutside } from "./assistant/_open";
import { getClerkEmailAddresses, loadDbUser, requireUser } from "./_auth";
import { companiesOfPerson } from "./_company";
import { requireFeature } from "./_features";
import { hasJobsToShow } from "./_guests";
import { inOtherCompanies, projectsAsOwnCustomer } from "./_ownProjects";
import { readableSubmitsFilter } from "./_readableSubmits";
import { notFound } from "./_submitWrite";

/**
 * „Rundgang“ for whoever asks: their version of it, and how far they are.
 * Nobody goes round in a company that only let them in for help.
 */
export async function openTour(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("tour");
  if (off) return { error: off };
  return gate.ctx.support ? { error: notFound() } : { ctx: gate.ctx };
}

/**
 * May this question of the „Rundgang“ still go to Claude? Then it is counted.
 * Otherwise the page shows a stored answer.
 */
export async function takesTourQuestion(ctx: AccessContext): Promise<boolean> {
  if (!(await isFeatureOn("tour"))) return false;
  const { answers, questions } = await featureConfig("tour");
  return answers === "real" && takeQuestion(ctx.dbUserId, questions);
}

export const isInOffice = ({ kind }: TourViewer): boolean =>
  kind === "admin" || kind === "office";

/** Who has an Anfrage of their own anywhere is a customer. */
async function roleOf(ctx: AccessContext): Promise<OrderRole> {
  const role = await roleOutside(ctx);
  if (role !== "guest") return role;
  const emails = await getClerkEmailAddresses(ctx.userId);
  return (await projectsAsOwnCustomer(emails)).length ? "customer" : "guest";
}

async function viewerOf(ctx: AccessContext): Promise<TourViewer> {
  const [role, companies] = await Promise.all([
    roleOf(ctx),
    loadDbUser(ctx.userId).then(companiesOfPerson),
  ]);
  const hasJobs = await hasJobsToShow(ctx, companies.length);
  return {
    kind: ctx.isAdmin
      ? "admin"
      : // Asked to do a job, and nothing else here: a Subfirma.
        role === "customer" && hasJobs
        ? "guest"
        : role,
    hasAssistant: await isFeatureOn(FEATURE_OF_ROLE[role]),
    hasJobs,
    canSeePrices: canSeePrices(ctx),
    canManageOffers: canManageOffers(ctx),
    canViewCalendar: canViewMontageCalendar(ctx),
  };
}

/** Until it is there: it is made when somebody starts. */
const SAMPLE_TO_COME: TourProject = { id: "", stepId: "", isSample: true };

/**
 * One they may read anyway, the newest; for somebody who only takes part at
 * other companies one of those. The tour changes nothing in it.
 */
async function ownProject(ctx: AccessContext): Promise<TourProject | null> {
  const getEmails = () => getClerkEmailAddresses(ctx.userId);
  const newestOf = async (person: AccessContext) => {
    const readable = await readableSubmitsFilter(person, getEmails);
    return Submit.find(
      { $and: [readable, { isSample: { $ne: true } }] },
      "createdAt"
    )
      .sort({ createdAt: -1 })
      .limit(1)
      .lean<{ _id: unknown; createdAt?: Date }[]>();
  };
  const here = await newestOf(ctx);
  const found = here.length
    ? here
    : (await inOtherCompanies(ctx, getEmails, newestOf))
        .flatMap(({ result }) => result)
        .sort((a, b) => Number(b.createdAt ?? 0) - Number(a.createdAt ?? 0));
  return found.length
    ? { id: String(found[0]._id), stepId: null, isSample: false }
    : null;
}

/** `known`: as it was just stored. */
export async function loadTour(
  ctx: AccessContext,
  known?: { state: TourState; asked: number }
): Promise<Tour> {
  const [viewer, { state, asked }, { welcome, hidden }, states, config] =
    await Promise.all([
      viewerOf(ctx),
      known ?? ownTour(ctx.dbUserId),
      loadSetup("tour"),
      loadFeatures(),
      featureConfig("tour"),
    ]);
  const inOffice = isInOffice(viewer);
  const project = inOffice ? await sampleForTour() : await ownProject(ctx);
  // What the dashboard shows them, no more.
  const features = featuresFor(ctx, states);
  const isOn = (key: FeatureKey) => !!features[key];
  const place = project ?? (inOffice ? SAMPLE_TO_COME : null);
  const chapters = chaptersFor(viewer, isOn, place, { hidden }).map(
    (chapter) => ({
      key: chapter.key,
      steps: stepsOf(chapter, viewer, isOn, place).map(({ key }) => key),
    })
  );
  return {
    viewer,
    state,
    project,
    chapters,
    isDue:
      chapters.length > 0 &&
      ctx.company.state === "active" &&
      isDue(state, todayInVienna()),
    news: newChapters(
      state,
      chapters.map(({ key }) => key)
    ),
    welcome,
    questionsLeft:
      inOffice && viewer.hasAssistant && config.answers === "real"
        ? Math.max(0, config.questions - asked)
        : 0,
  };
}
