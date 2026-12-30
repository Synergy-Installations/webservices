import { NextRequest } from "next/server";
import { listMessages, postMessage } from "../../../../../_messages";

type Params = { params: { id: string; stepId: string; locale?: string } };

export const GET = (req: NextRequest, { params }: Params) =>
  listMessages(req, params.id, { stepId: params.stepId });

export const POST = (req: NextRequest, { params }: Params) =>
  postMessage(req, params.id, { stepId: params.stepId }, params.locale);
