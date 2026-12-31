import { NextRequest } from "next/server";
import { listMessages, postMessage } from "../../../../../_messages";
import { projectRoute } from "../../../../../_company";

type Params = { params: { id: string; chatId: string; locale?: string } };

const handleGet = (req: NextRequest, { params }: Params) =>
  listMessages(req, params.id, { chatId: params.chatId });

const handlePost = (req: NextRequest, { params }: Params) =>
  postMessage(req, params.id, { chatId: params.chatId }, params.locale);

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
