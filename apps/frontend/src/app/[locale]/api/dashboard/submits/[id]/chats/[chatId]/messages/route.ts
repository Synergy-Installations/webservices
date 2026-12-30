import { NextRequest } from "next/server";
import { listMessages, postMessage } from "../../../../../_messages";

type Params = { params: { id: string; chatId: string; locale?: string } };

export const GET = (req: NextRequest, { params }: Params) =>
  listMessages(req, params.id, { chatId: params.chatId });

export const POST = (req: NextRequest, { params }: Params) =>
  postMessage(req, params.id, { chatId: params.chatId }, params.locale);
