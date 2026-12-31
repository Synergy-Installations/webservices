import { loadOperations } from "@com.synergy/frontend-backend-dashboard/operations/notes";
import { json } from "../../_auth";
import { operatorRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed } from "../../_submitWrite";

/** „Betrieb“: numbers and names of functions, nothing of what is in there. */
async function handleGet() {
  const off = await requireFeature("operations");
  if (off) return off;
  try {
    return json({ success: true, data: await loadOperations() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
