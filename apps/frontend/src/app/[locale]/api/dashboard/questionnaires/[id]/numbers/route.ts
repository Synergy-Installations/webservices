import { NextRequest } from "next/server";
import { readDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  loadDays,
  loadVersion,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import { pageName } from "@com.synergy/frontend-backend-dashboard/forms/publishCheck";
import {
  numberPeriod,
  sumNumbers,
} from "@com.synergy/frontend-backend-dashboard/forms/statistics";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { openForm } from "../../../_questionnaires";
import { failed } from "../../../_submitWrite";

type Params = { params: { id: string } };

const DAY_MS = 24 * 60 * 60 * 1000;

/** How many opened, began and sent it: ?days=30. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openForm(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const { form } = gate;
    const days = numberPeriod(req.nextUrl.searchParams.get("days"));
    const since = todayInVienna(new Date(Date.now() - (days - 1) * DAY_MS));
    const online =
      (form.publishedVersion &&
        (await loadVersion(params.id, form.publishedVersion))) ||
      readDefinition(form.draft);
    const numbers = sumNumbers(
      await loadDays(params.id, since),
      online.pages.map(({ key }) => key)
    );
    return json({
      success: true,
      data: {
        ...numbers,
        days,
        stopped: numbers.stopped.map((entry, index) => ({
          ...entry,
          name: pageName(online.pages[index], index),
        })),
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
