/** What the pages of the office need to know of every service. Pure. */
import type { Service, ServiceMeasure } from "./definition";

export interface ServiceSummary {
  key: string;
  name: string;
  icon: string;
  isOn: boolean;
  measure: ServiceMeasure;
}

export const summaryOf = ({
  key,
  name,
  icon,
  isOn,
  measure,
}: Service): ServiceSummary => ({ key, name, icon, isOn, measure });
