import { useEffect } from "react";
import { useCompanyName } from "../../companies/useCompanyName";

/**
 * What stands in the tab of the browser: „Zahlungen · Synergie“, in another
 * company with its name. The layout sets the name alone before that.
 */
export function usePageTitle(title: string): void {
  const company = useCompanyName("Synergie");
  useEffect(() => {
    const wanted = title ? `${title} · ${company}` : company;
    const write = () => {
      if (document.title !== wanted) document.title = wanted;
    };
    write();
    // Next puts the title of the layout back whenever it loads a page again.
    const watching = new MutationObserver(write);
    watching.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      watching.disconnect();
      // The next page may have no title of its own.
      document.title = company;
    };
  }, [title, company]);
}
