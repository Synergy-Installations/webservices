/** What the PV question of a questionnaire needs from outside. */
import type { AbstractIntlMessages } from "next-intl";
import type { FormLanguage } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import type { ShownPvOptions } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import type { PvPlan } from "@com.synergy/frontend-backend-dashboard/pvPlan";
import type { PvGuidePrices } from "@com.synergy/frontend-backend-dashboard/pvPrices";

/** Comes with the page. */
export interface PagePv {
  /** By id; the standard one („“) is not in here. */
  configurators: Record<string, ShownPvOptions>;
  /** Only the texts of the PV-Konfigurator, not of the whole website. */
  texts: Partial<Record<FormLanguage, AbstractIntlMessages>>;
}

export type AskPrices = (
  configurator: string,
  plan: PvPlan,
  signal: AbortSignal
) => Promise<PvGuidePrices>;

/** Without one (`null`) there is no PV-Konfigurator. */
export interface PvServer extends PagePv {
  askPrices: AskPrices;
  /**
   * The preview of a phone in the editor: the window around it is wide, so
   * the PV-Konfigurator would not fit in. It only says so.
   */
  isTooNarrow?: boolean;
}
