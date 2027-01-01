import { NextRequest } from "next/server";
import { stopAll } from "@com.synergy/frontend-backend-dashboard/processes/control";
import { processSettings } from "@com.synergy/frontend-backend-dashboard/processes/settings";
import { json } from "../../../../_auth";
import { companyRoute } from "../../../../_company";
import { openProcessSettings, processFailed } from "../../../../_processes";
import { recordArea } from "../../../../_setup";
import { notFound } from "../../../../_submitWrite";

/** „Laufende beenden“: everything of one process that is going on. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { processId: string } }
) {
  const gate = await openProcessSettings(req);
  if ("error" in gate) return gate.error;
  try {
    const { processes } = await processSettings();
    const process = processes.find(({ id }) => id === params.processId);
    if (!process) return notFound();
    const stopped = await stopAll(process.id, new Date());
    if (stopped) {
      await recordArea(gate.ctx, "processes", [
        {
          key: `Ablauf „${process.name}“: laufende beendet`,
          before: null,
          after: stopped,
        },
      ]);
    }
    return json({ success: true, data: { stopped } });
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = companyRoute(handlePost);
