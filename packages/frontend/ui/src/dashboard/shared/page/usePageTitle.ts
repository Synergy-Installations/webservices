import { useEffect } from "react";
import { useCompanyName } from "../../companies/useCompanyName";

/**
 * What stands in the tab of the browser: „Zahlungen · Synergie“, in another
 * company with its name. The layout sets the name alone before that.
 */
export function usePageTitle(title: string): void {
  const company = useCompanyName("Synergie");
  useEffect(() => {
    document.title = title ? `${title} · ${company}` : company;
    return () => {
      // The next page may have no title of its own.
      document.title = company;
    };
  }, [title, company]);
}
