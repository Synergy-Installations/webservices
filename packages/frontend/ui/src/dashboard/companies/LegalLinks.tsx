import { Fragment } from "react";
import type { LegalLink } from "@com.synergy/frontend-backend-dashboard/companies/legal";
import { linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/** „AGB (Jänner 2027) und Auftragsverarbeitung (Jänner 2027)“, to open. */
export const LegalLinks = ({ links }: { links: readonly LegalLink[] }) => {
  const t = useT();
  return links.length ? (
    <>
      {links.map(({ id, name, label, url }, index) => (
        <Fragment key={id}>
          {index > 0 && t(" und ")}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClasses}
          >
            {t(name)}
          </a>{" "}
          ({t(label)})
        </Fragment>
      ))}
    </>
  ) : (
    <>{t("den Bedingungen")}</>
  );
};

export default LegalLinks;
