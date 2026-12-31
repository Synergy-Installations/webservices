"use client";

import type { CSSProperties, ReactNode } from "react";
import { lookVariables } from "@com.synergy/frontend-backend-dashboard/companies/look";
import type { ShownDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  formColor,
  formVariables,
} from "@com.synergy/frontend-backend-dashboard/forms/look";

/** What is shown of the company in its questionnaires. */
export interface FormCompany {
  name: string;
  /** "" without. */
  logo: string;
  color: string;
  /** "" as long as none is entered. */
  privacyUrl: string;
}

/**
 * The questionnaire in the colours, font and corners somebody chose. Colours
 * come from variables, so that it looks the same on the page, embedded and in
 * the preview of the editor.
 */
export const FormSheet = ({
  definition,
  company,
  children,
}: {
  definition: Pick<ShownDefinition, "look" | "language" | "title" | "intro">;
  company: FormCompany;
  children: ReactNode;
}) => {
  const { look, language, title, intro } = definition;
  const color = formColor(look, company);
  const hasLogo = look.showLogo && !!company.logo;
  return (
    <div
      lang={language}
      className="min-w-0 text-base leading-normal text-gray-900 [overflow-wrap:anywhere]"
      style={
        {
          ...lookVariables({ color, accentColor: color }),
          ...formVariables(look, company),
          background: "var(--form-background)",
          fontFamily: "var(--form-font)",
        } as CSSProperties
      }
    >
      <div className="mx-auto max-w-2xl px-4 py-6">
        {(hasLogo || title || intro) && (
          <header className="mb-6">
            {hasLogo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={company.logo}
                alt={company.name}
                className="mb-5 h-12 w-auto max-w-[12rem] object-contain object-left"
              />
            )}
            {title && (
              <h1 className="text-2xl font-bold leading-tight">{title}</h1>
            )}
            {intro && (
              <p className="mt-2 whitespace-pre-line text-gray-700">{intro}</p>
            )}
          </header>
        )}
        {children}
      </div>
    </div>
  );
};

export default FormSheet;
