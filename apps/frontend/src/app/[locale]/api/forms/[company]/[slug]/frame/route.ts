import { NextRequest } from "next/server";
import { frameOf } from "../../../../../../../lib/publicForms/ownFormPage";
import { json } from "../../../../dashboard/_auth";
import { formRoute } from "../../../../dashboard/_company";

type Params = { params: { slug: string } };

/**
 * For the middleware, which writes the header: on which websites this
 * questionnaire may stand, and its language. Nothing secret, the page says
 * the same.
 */
const handleGet = async (_req: NextRequest, { params }: Params) =>
  json({ success: true, data: await frameOf(params.slug) });

export const GET = formRoute(handleGet);
