import type { FormPageProps } from "@com.synergy/frontend-ui/ownForms/FormPage";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import { lookOrStandard } from "@com.synergy/frontend-backend-dashboard/companies/lookStore";
import { logoPath } from "@com.synergy/frontend-backend-dashboard/companies/logoAddress";
import { forVisitors } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  allowedOrigins,
  FORM_API,
} from "@com.synergy/frontend-backend-dashboard/forms/embed";
import {
  findOnlineForm,
  type OnlineForm,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import type { FormLanguage } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import { startVisit } from "@com.synergy/frontend-backend-dashboard/forms/visit";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formPage } from "../company";
import { loadOnlineForm, pagePv } from "./ownFormPv";

/** What `/f/<company>/<slug>` shows; null if nothing is online there. */
export const loadFormPage = (
  company: string,
  slug: string,
  isEmbedded: boolean
): Promise<FormPageProps | null> =>
  formPage(company, async () => {
    if (!(await isFeatureOn("questionnaires"))) return null;
    if (isEmbedded && !(await isFeatureOn("questionnaireEmbed"))) return null;
    await dbConnect();
    const [form, { websites, privacyUrl }] = await Promise.all([
      loadOnlineForm(slug),
      loadSetup("forms"),
    ]);
    if (!form) return null;
    return {
      ...(await shownForm(form)),
      company: { ...(await shownCompany()), privacyUrl },
      api: `${FORM_API}/${encodeURIComponent(company)}/${form.slug}`,
      visit: startVisit(form),
      embeddedOn: isEmbedded ? allowedOrigins(form.websites, websites) : null,
    };
  });

async function shownForm({ definition }: OnlineForm) {
  const [{ maxFileMb }, pv] = await Promise.all([
    featureConfig("questionnaires"),
    pagePv(definition),
  ]);
  return {
    definition: forVisitors(definition),
    pv,
    today: todayInVienna(),
    maxFileMb,
  };
}

/** What a questionnaire shows of the company; the editor asks too. */
export async function shownCompany() {
  const [{ name }, { color, logo }, saysFilesStay] = await Promise.all([
    companyIdentity(),
    lookOrStandard(),
    isFeatureOn("keepQuestionnaireFiles"),
  ]);
  return {
    name,
    color,
    logo: logoPath(currentCompanyId(), logo) ?? "",
    saysFilesStay,
  };
}

/** For the look-up of the middleware (api/forms/…/frame). */
export async function frameOf(
  slug: string
): Promise<{ origins: string[]; language: FormLanguage }> {
  if (!(await isFeatureOn("questionnaires"))) {
    return { origins: [], language: "de" };
  }
  await dbConnect();
  const [form, { websites }, isEmbedOn] = await Promise.all([
    findOnlineForm(slug),
    loadSetup("forms"),
    isFeatureOn("questionnaireEmbed"),
  ]);
  return {
    origins: form && isEmbedOn ? allowedOrigins(form.websites, websites) : [],
    language: form?.definition.language ?? "de",
  };
}
