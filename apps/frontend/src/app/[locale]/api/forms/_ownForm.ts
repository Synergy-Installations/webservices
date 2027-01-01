import type { NextRequest } from "next/server";
import type { AnswerRules } from "@com.synergy/frontend-backend-dashboard/forms/answers";
import type { OnlineForm } from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import {
  type FormWords,
  formWords,
} from "@com.synergy/frontend-backend-dashboard/forms/texts";
import {
  isFileOfVisit,
  readVisit,
  type Visit,
} from "@com.synergy/frontend-backend-dashboard/forms/visit";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { loadOnlineForm } from "../../../../lib/publicForms/ownFormPv";
import { json } from "../dashboard/_auth";

/** Answers and names of files, never the files themselves. */
const MAX_BODY_CHARS = 300_000;

export const refuseForm = (
  message: string,
  status = 400,
  more: Record<string, unknown> = {}
): Response => json({ success: false, error: message, ...more }, status);

export interface OpenedVisit {
  form: OnlineForm;
  visit: Visit;
  body: Record<string, unknown>;
  words: FormWords;
  rules: AnswerRules;
}

/**
 * Every request of the page of a questionnaire: sent from that page, with a
 * visit we gave out, and the questionnaire is (still) online. The visitor
 * stays on the version they began with.
 */
export async function openVisit(
  req: NextRequest,
  slug: string
): Promise<OpenedVisit | { error: Response }> {
  if (!isFromHere(req)) return { error: refuseForm("Not allowed", 403) };
  const body = await readBody(req);
  const visit = readVisit(body?.visit);
  if (!body || !visit) return { error: refuseForm("Not valid") };
  if (!(await isFeatureOn("questionnaires"))) {
    return { error: refuseForm("Not available", 404) };
  }
  await dbConnect();
  const form = await loadOnlineForm(slug, visit.version);
  if (!form || form.id !== visit.formId) {
    return { error: refuseForm("Not available", 404) };
  }
  const { language, buttons } = form.definition;
  const words = formWords(language, buttons);
  const { maxFileMb } = await featureConfig("questionnaires");
  return {
    form,
    visit,
    body,
    words,
    rules: {
      words,
      maxFileMb,
      language: form.definition.language,
      today: todayInVienna(),
      isOwnFile: (path) => isFileOfVisit(path, visit),
    },
  };
}

/** Browsers name the page a request comes from; ours come from our own. */
function isFromHere(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

async function readBody(
  req: NextRequest
): Promise<Record<string, unknown> | null> {
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_CHARS) return null;
    const body: unknown = JSON.parse(text);
    return isObject(body) ? body : null;
  } catch {
    return null;
  }
}
