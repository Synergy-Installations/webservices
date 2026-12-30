import { NextRequest } from "next/server";
import { openOrder } from "../../../_order";
import { failed } from "../../../_submitWrite";
import { answerWithWork } from "./_work";

/** Zusatzleistungen and hours of an Anfrage. */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openOrder(req, params.id, "extraServices", [
    "office",
    "crew",
    "customer",
  ]);
  if ("error" in gate) return gate.error;
  try {
    return await answerWithWork(gate);
  } catch (error) {
    return failed(error);
  }
}
