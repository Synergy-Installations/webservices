import { NextRequest } from "next/server";
import Qualification from "@com.synergy/frontend-backend-dashboard/models/qualification";
import {
  listQualifications,
  soonDays,
} from "@com.synergy/frontend-backend-dashboard/portal/crewStore";
import {
  parseQualification,
  QUALIFICATION_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/portal/qualifications";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { openGuestSide } from "../../_guests";
import { failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

const answer = async (status = 200, more: object = {}) =>
  json(
    {
      success: true,
      data: {
        list: await listQualifications(),
        soonDays: await soonDays(),
        ...more,
      },
    },
    status
  );

async function handleGet(req: NextRequest) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate.error;
  try {
    return await answer();
  } catch (error) {
    return failed(error);
  }
}

/** `{ kind, name, validUntil }`; the proof follows on its own. */
async function handlePost(req: NextRequest) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate.error;
  const parsed = parseQualification(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const { count } = QUALIFICATION_LIMITS;
    if ((await Qualification.countDocuments({})) >= count) {
      return refuse({ name: `Mehr als ${count} Einträge gehen nicht.` });
    }
    const { _id } = await Qualification.create(parsed.value);
    return await answer(201, { id: String(_id) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { inReadOnly: true });
