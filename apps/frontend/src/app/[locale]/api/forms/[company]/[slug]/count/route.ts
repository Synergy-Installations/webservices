import { NextRequest } from "next/server";
import { countReport } from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import { readReport } from "@com.synergy/frontend-backend-dashboard/forms/statistics";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { json } from "../../../../dashboard/_auth";
import { formRoute } from "../../../../dashboard/_company";
import { openVisit } from "../../../_ownForm";

type Params = { params: { slug: string } };

/**
 * Counts that somebody opened, began or went on: { visit, what, page? }. Only
 * numbers; which visit it was is not kept. Never matters to the visitor.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  try {
    const opened = await openVisit(req, params.slug);
    if ("error" in opened) return opened.error;
    const { form, body } = opened;
    const report = readReport(
      body,
      new Set(form.definition.pages.map(({ key }) => key))
    );
    if (!report) return json({ success: false }, 400);
    const { allowed } = await checkRateLimit("own-form-count", req.headers);
    if (allowed) await countReport(form.id, report);
  } catch (error) {
    console.error("OWN_FORM_COUNT_FAILED", error);
  }
  return json({ success: true });
}

export const POST = formRoute(handlePost);
