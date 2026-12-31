import { useEffect } from "react";
import {
  type CompanyColors,
  LOOK_VARIABLES,
  lookVariables,
} from "@com.synergy/frontend-backend-dashboard/companies/look";

/** The whole page in the colours of the company; without any as always. */
export function useCompanyLook(colors: CompanyColors | undefined): void {
  const { color = "", accentColor = "" } = colors ?? {};
  const isKnown = !!colors;
  useEffect(() => {
    // Until it is known the page keeps what came with it.
    if (!isKnown) return;
    const { style } = document.documentElement;
    const variables = lookVariables({ color, accentColor });
    for (const name of LOOK_VARIABLES) {
      if (variables[name]) style.setProperty(name, variables[name]);
      else style.removeProperty(name);
    }
  }, [isKnown, color, accentColor]);
}
