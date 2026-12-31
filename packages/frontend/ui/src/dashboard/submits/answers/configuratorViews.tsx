"use client";

import { Lightbulb, Sun } from "lucide-react";
import type { ConfiguratorPayload } from "@com.synergy/frontend-backend-dashboard/submitSources";
import type { PvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  planRows,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { AdviserRequest } from "@com.synergy/frontend-backend-dashboard/adviser/result";
import { requestRows } from "@com.synergy/frontend-backend-dashboard/adviser/summary";
import { useAdviserFormats, useAdviserTexts } from "../../../adviser/texts";
import { usePvFormats, usePvTexts } from "../../../pvConfigurator/fields";
import { Card } from "../../shared/page/Card";
import { DetailList } from "../../shared/page/DetailList";
import { useT } from "../../shared/language/useT";

/**
 * The PV plan as the customer saw it at the end of the PV-Konfigurator
 * (the same lines as in the questionnaire), without the map.
 */
const PvPlanCard = ({ plan, title }: { plan: PvPlan; title: string }) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const say = useT();
  const rows = planRows(plan, t as Translate, formats);
  return (
    <Card title={title} icon={Sun}>
      {rows.length ? (
        <DetailList rows={rows} />
      ) : (
        <p className="text-gray-600">
          {say("Der Plan enthält noch keine Flächen.")}
        </p>
      )}
    </Card>
  );
};

/**
 * The answers from the Berater and the ranges the customer saw, calculated
 * with the prices of that day.
 */
const AdviserCard = ({
  request,
  title,
}: {
  request: AdviserRequest;
  title: string;
}) => {
  const t = useT();
  const { understood, estimate } = requestRows(
    request,
    useAdviserTexts(),
    useAdviserFormats()
  );
  return (
    <Card title={title} icon={Lightbulb}>
      <DetailList rows={estimate} />
      <div className="mt-4 border-t border-gray-200 pt-4">
        <DetailList rows={understood} />
      </div>
      <p className="mt-3 text-sm text-gray-600">
        {t(
          `Erste Einschätzung aus Richtwerten${request.estimate ? ` vom ${formatDay(request.estimate.day)}` : ""}, kein Angebot.`
        )}
      </p>
    </Card>
  );
};

/**
 * One card per configurator (see CONFIGURATORS in submitSources.ts). A new
 * configurator adds its card here.
 */
export const ConfiguratorCard = ({
  item,
  title,
}: {
  item: ConfiguratorPayload;
  title: string;
}) => {
  switch (item.kind) {
    case "pv":
      return <PvPlanCard plan={item.payload} title={title} />;
    case "adviser-heat-pump":
    case "adviser-storage":
    case "adviser-renovation":
    case "adviser-tariff":
      return <AdviserCard request={item.payload} title={title} />;
    default:
      return null;
  }
};
