"use client";

import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { buttonClasses } from "../shared/page/classes";
import { SectionPages } from "../shared/sections/SectionPages";
import { SETTINGS_SECTIONS } from "./sections";

/** „Einstellungen“ of the company. Every section saves itself. */
export const SettingsPage = ({ children }: { children?: React.ReactNode }) => {
  const { isOn } = useFeatures();
  return (
    <SectionPages
      title="Einstellungen"
      base="/dashboard/einstellungen"
      sections={SETTINGS_SECTIONS}
      nobody="Diese Seite ist nur für Administratoren."
      action={
        isOn("stepTemplateEditor") && (
          <Link href="/dashboard/vorlagen" className={buttonClasses()}>
            Vorlagen für Schritte
          </Link>
        )
      }
    >
      {children}
    </SectionPages>
  );
};

export default SettingsPage;
