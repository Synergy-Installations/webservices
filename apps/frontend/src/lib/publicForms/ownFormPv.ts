/** The PV-Konfigurator as a question of an own questionnaire. Server only. */
import { type AbstractIntlMessages, createTranslator } from "next-intl";
import type { PagePv } from "@com.synergy/frontend-ui/ownForms/FormPage";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import type { CheckedAnswers } from "@com.synergy/frontend-backend-dashboard/forms/answers";
import {
  type QuestionnaireDefinition,
  questionsOf,
  withoutKind,
} from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  findOnlineForm,
  type OnlineForm,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import type { FormLanguage } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  listConfigurators,
  loadConfigurator,
  toConfiguratorView,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/configuratorStore";
import {
  fitPlan,
  officePriceRows,
  ownGuidePrices,
  type PvOptions,
  shownPvOptions,
} from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import type { PvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  planRows,
  pvFormats,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { loadPriceList } from "@com.synergy/frontend-backend-dashboard/pvPriceListStore";
import type {
  PvGuidePrices,
  PvPriceList,
} from "@com.synergy/frontend-backend-dashboard/pvPrices";

/** As it is online, without PV questions while they are switched off. */
export async function loadOnlineForm(
  slug: string,
  version?: number
): Promise<OnlineForm | null> {
  const form = await findOnlineForm(slug, version);
  return !form || (await isFeatureOn("ownPvConfigurators"))
    ? form
    : { ...form, definition: withoutKind(form.definition, "pv") };
}

const pvQuestions = (definition: Pick<QuestionnaireDefinition, "pages">) =>
  questionsOf(definition).filter(({ kind }) => kind === "pv");

/** Is this the configurator of a question, and not any other? */
export const usesConfigurator = (
  definition: Pick<QuestionnaireDefinition, "pages">,
  id: unknown
): id is string =>
  pvQuestions(definition).some(({ configurator }) => configurator === id);

function pvTexts(language: FormLanguage): AbstractIntlMessages {
  const { PvConfigurator } = (language === "en" ? english : german).LandingPage;
  return {
    LandingPage: { PvConfigurator },
  } as unknown as AbstractIntlMessages;
}

export async function pagePv(
  definition: Pick<QuestionnaireDefinition, "pages" | "language">
): Promise<PagePv | null> {
  const questions = pvQuestions(definition);
  if (!questions.length) return null;
  const configurators: PagePv["configurators"] = {};
  for (const { configurator } of questions) {
    const own = configurator ? await loadConfigurator(configurator) : null;
    if (own) configurators[configurator] = own.shown;
  }
  const { language } = definition;
  return { configurators, texts: { [language]: pvTexts(language) } };
}

/** For the editor: every configurator of the company, in both languages. */
export async function allPv(): Promise<PagePv> {
  const shown = (await listConfigurators())
    .map(toConfiguratorView)
    .map(({ id, name, options }) => shownPvOptions(id, name, options));
  return {
    configurators: Object.fromEntries(
      shown.map((options) => [options.key, options])
    ),
    texts: { de: pvTexts("de"), en: pvTexts("en") },
  };
}

interface Priced {
  options: PvOptions | null;
  list: PvPriceList | null;
  /** As the configurator allows it, whatever the browser sent. */
  plan: PvPlan;
}

/** `id` "" is the standard one, with the price list of „PV-Preise“. */
async function open(id: string, plan: PvPlan): Promise<Priced> {
  const own = id ? await loadConfigurator(id) : null;
  return own
    ? { options: own.options, list: own.list, plan: fitPlan(plan, own.shown) }
    : {
        options: null,
        // A deleted one has no prices; it is not the standard one.
        list: id ? null : await loadPriceList(),
        plan: fitPlan(plan, null),
      };
}

export async function pvPrices(
  id: string,
  sent: PvPlan
): Promise<PvGuidePrices> {
  const { options, list, plan } = await open(id, sent);
  return ownGuidePrices(list, options, plan);
}

/** What was planned in lines; the office reads German. */
function officePlanRows(plan: PvPlan): [string, string][] {
  const t = createTranslator({
    locale: "at-AT",
    messages: german,
    namespace: "LandingPage.PvConfigurator",
  }) as unknown as Translate;
  return planRows(plan, t, pvFormats("at-AT")).map(({ label, value }) => [
    label,
    value,
  ]);
}

/**
 * Before an Anfrage is stored: only what the company offers stays in the
 * plan. Also gives the lines for the office: what was planned and what it
 * costs exactly.
 */
export async function settlePv(checked: CheckedAnswers): Promise<{
  checked: CheckedAnswers;
  officeRows: [string, string][];
}> {
  const answers = { ...checked.answers };
  const officeRows: [string, string][] = [];
  for (const question of checked.shown.flatMap((page) => page.questions)) {
    const sent = answers[question.key];
    if (question.kind !== "pv" || !sent) continue;
    const { options, list, plan } = await open(
      question.configurator,
      sent as PvPlan
    );
    answers[question.key] = plan;
    officeRows.push(
      ...officePlanRows(plan),
      ...officePriceRows(list, options, plan)
    );
  }
  return { checked: { ...checked, answers }, officeRows };
}
