import { useMemo } from "react";
import { useAskPvPricesMutation } from "@com.synergy/frontend-backend-dashboard/api/pvConfigurators";
import type { PvPreview } from "@com.synergy/frontend-backend-dashboard/api/questionnaires";
import type { PvServer } from "../../../ownForms/pvServer";

/** For trying out PV questions in the dashboard: real prices, no Anfrage. */
export function usePvServer(pv: PvPreview | null): PvServer | null {
  const [ask] = useAskPvPricesMutation();
  return useMemo(
    () =>
      pv && {
        ...pv,
        askPrices: async (configurator, plan) =>
          (await ask({ configurator, plan }).unwrap()).data,
      },
    [pv, ask]
  );
}
