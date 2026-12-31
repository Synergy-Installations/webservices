import { NextRequest } from "next/server";
import { readDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import { publishForm } from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import {
  mayPublish,
  publishProblems,
} from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { refuseWithoutRoom } from "../../../_limits";
import {
  formsContext,
  openForm,
  recordForm,
  refuseSave,
  toDetails,
} from "../../../_questionnaires";
import { badRequest, failed, readJsonBody } from "../../../_submitWrite";

type Params = { params: { id: string } };

/** Puts the saved draft online: { version }. */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openForm(req, params.id);
  if ("error" in gate) return gate.error;
  const { ctx, form } = gate;
  try {
    const body = (await readJsonBody(req)) as { version?: unknown } | null;
    if (typeof body?.version !== "number") return badRequest();
    const problems = publishProblems(
      readDefinition(form.draft),
      await formsContext(req)
    );
    if (!mayPublish(problems)) {
      return json(
        {
          success: false,
          error: "So kann der Fragebogen noch nicht online gehen.",
          problems,
        },
        400
      );
    }
    // A retired one takes no room; online it does again.
    const full = form.isRetired && (await refuseWithoutRoom("questionnaires"));
    if (full) return full;
    const result = await publishForm(params.id, body.version, ctx.dbUserId);
    if ("error" in result) return refuseSave(result);
    await recordForm(ctx, result.form, "update", [
      {
        key: "Online",
        before: form.publishedVersion
          ? `Fassung ${form.publishedVersion}`
          : null,
        after: `Fassung ${result.form.publishedVersion}`,
      },
    ]);
    return json({ success: true, data: toDetails(result.form) });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost);
