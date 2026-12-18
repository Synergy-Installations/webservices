"use client";

import { Sun } from "lucide-react";
import type { ConfiguratorPayload } from "@com.synergy/frontend-backend-dashboard/submitSources";
import type { PvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import {
  planRows,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/pvSummary";
import { usePvFormats, usePvTexts } from "../../../pvConfigurator/fields";
import { Card } from "../../shared/page/Card";
import { DetailList } from "../../shared/page/DetailList";

/**
 * The PV plan as the customer saw it at the end of the PV-Konfigurator
 * (the same lines as in the questionnaire), without the map.
 */
const PvPlanCard = ({ plan, title }: { plan: PvPlan; title: string }) => {
  const t = usePvTexts();
  const formats = usePvFormats();
  const rows = planRows(plan, t as Translate, formats);
  return (
    <Card title={title} icon={Sun}>
      {rows.length ? (
        <DetailList rows={rows} />
      ) : (
        <p className="text-gray-600">Der Plan enthält noch keine Flächen.</p>
      )}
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
    default:
      return null;
  }
};
