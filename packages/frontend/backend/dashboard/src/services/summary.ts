/** What the pages of the office need to know of every service. Pure. */
import type { Service, ServiceMeasure } from "./definition";

export interface ServiceSummary {
  key: string;
  name: string;
  icon: string;
  isOn: boolean;
  /** Which of the shipped ones it was made from; "" = none. */
  origin: string;
  measure: ServiceMeasure;
}

export const summaryOf = ({
  key,
  name,
  icon,
  isOn,
  origin,
  measure,
}: Service): ServiceSummary => ({ key, name, icon, isOn, origin, measure });
