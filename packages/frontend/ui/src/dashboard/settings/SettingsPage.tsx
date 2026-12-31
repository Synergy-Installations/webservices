"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { buttonClasses } from "../shared/page/classes";
import { SectionPages } from "../shared/sections/SectionPages";
import { SETTINGS_SECTIONS } from "./sections";
import { useT } from "../shared/language/useT";

/** „Einstellungen“ of the company. Every section saves itself. */
export const SettingsPage = ({ children }: { children?: React.ReactNode }) => {
  const t = useT();
  const { isOn } = useFeatures();
  return (
    <SectionPages
      title={t("Einstellungen")}
      base="/dashboard/einstellungen"
      sections={SETTINGS_SECTIONS}
      nobody={t("Diese Seite ist nur für Administratoren.")}
      action={
        isOn("stepTemplateEditor") && (
          <Link href="/dashboard/vorlagen" className={buttonClasses()}>
            {t("Vorlagen für Schritte")}
          </Link>
        )
      }
    >
      {children}
    </SectionPages>
  );
};

export default SettingsPage;
