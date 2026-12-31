import { Fragment } from "react";
import type { LegalLink } from "@com.synergy/frontend-backend-dashboard/companies/legal";
import { linkClasses } from "../shared/page/classes";

/** „AGB (Jänner 2027) und Auftragsverarbeitung (Jänner 2027)“, to open. */
export const LegalLinks = ({ links }: { links: readonly LegalLink[] }) =>
  links.length ? (
    <>
      {links.map(({ id, name, label, url }, index) => (
        <Fragment key={id}>
          {index > 0 && " und "}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClasses}
          >
            {name}
          </a>{" "}
          ({label})
        </Fragment>
      ))}
    </>
  ) : (
    <>den Bedingungen</>
  );

export default LegalLinks;
