import { createTranslator } from "next-intl";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isWebsiteAssistantHere } from "@com.synergy/frontend-backend-dashboard/assistant/limits";
import { eventStream } from "@com.synergy/frontend-backend-dashboard/assistant/stream";
import {
  readVisitorMessages,
  runVisitorChat,
} from "@com.synergy/frontend-backend-dashboard/assistant/visitorRun";
import { loadVisitorFeatures } from "@com.synergy/frontend-backend-dashboard/adviser/offeredStore";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { websiteAssistant } from "@com.synergy/frontend-backend-dashboard/websiteAssistant/assistant";
import {
  situationOf,
  type WebsiteContext,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/context";
import {
  pageAt,
  readLocale,
} from "@com.synergy/frontend-backend-dashboard/websiteAssistant/pages";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import { readForm } from "../../../../lib/publicForms/responses";
import { publicRoute } from "../dashboard/_company";

export const runtime = "nodejs";
/** Claude may need a moment; the run ends by itself before that. */
export const maxDuration = 60;

/**
 * Public: one question to the assistant on the website, answered as a stream
 * of events. The browser sends the conversation along; nothing of it is
 * stored. The limits of the settings page are checked in `runVisitorChat`.
 */
async function handlePost(req: NextRequest) {
  const body = await readForm(req, z.record(z.string(), z.unknown()));
  const messages = readVisitorMessages(body);
  if (!body || !messages) {
    return NextResponse.json({ error: "Incomplete" }, { status: 400 });
  }
  const features = await loadVisitorFeatures();
  if (!(await isWebsiteAssistantHere())) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  const locale = readLocale(body.locale);
  const context: WebsiteContext = {
    locale,
    features,
    texts: (namespace) =>
      createTranslator({
        locale,
        messages: (locale === "en" ? english : german) as Record<string, any>,
        namespace: `LandingPage.${namespace}`,
      }) as Translate,
  };
  return eventStream((emit, signal) =>
    runVisitorChat({
      headers: req.headers,
      messages,
      assistant: websiteAssistant,
      context,
      situation: situationOf(context, pageAt(body.page)),
      emit,
      signal,
    })
  );
}

export const POST = publicRoute(handlePost);
