import { NextRequest } from "next/server";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { finishedAmong } from "@com.synergy/frontend-backend-dashboard/tour/store";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { loadPeople } from "../../_people";
import { failed } from "../../_submitWrite";

/**
 * Who works here and is through with the „Rundgang“: yes or no, never how
 * far or when. Nobody at all while the company does not want to see it.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("tour");
  if (off) return off;
  try {
    const { showWho } = await featureConfig("tour");
    if (!showWho) return json({ success: true, data: { people: null } });
    const people = (await loadPeople()).filter(({ hasAccount }) => hasAccount);
    const finished = await finishedAmong(people.map(({ _id }) => _id));
    return json({
      success: true,
      data: {
        people: people.map((person) => ({
          _id: person._id,
          name: personLabel(person),
          isDone: finished.has(person._id),
        })),
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
