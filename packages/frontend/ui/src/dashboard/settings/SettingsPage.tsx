"use client";

import { useState } from "react";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";
import { AiUsage } from "./AiUsage";
import { CompanyForm } from "./CompanyForm";
import { FeatureSettings } from "./FeatureSettings";
import { MontageRulesForm } from "./MontageRulesForm";

const SECTIONS = [
  { key: "features", label: "Funktionen", Content: FeatureSettings },
  { key: "montage", label: "Montagekalender", Content: MontageRulesForm },
  { key: "company", label: "Firmendaten", Content: CompanyForm },
  { key: "claude", label: "Claude", Content: AiUsage },
] as const;

type SectionKey = (typeof SECTIONS)[number]["key"];

/**
 * „Einstellungen“, for admins: what the platform does, the rules of the
 * Montagekalender, the data of the company and how often Claude was asked.
 * Every section saves itself.
 */
export const SettingsPage = () => {
  const { isAdmin, isLoading } = useAccess();
  const { isOn } = useFeatures();
  const [open, setOpen] = useState<SectionKey>("features");
  // A section stays there once opened, so that nothing typed is lost.
  const [visited, setVisited] = useState<SectionKey[]>(["features"]);

  if (isLoading) {
    return (
      <PageShell title="Einstellungen">
        <p role="status" className="text-sm text-gray-600">
          Wird geladen…
        </p>
      </PageShell>
    );
  }
  if (!isAdmin) {
    return (
      <PageShell title="Einstellungen">
        <EmptyState title="Diese Seite ist nur für Administratoren." />
      </PageShell>
    );
  }
  return (
    <PageShell
      title="Einstellungen"
      action={
        isOn("stepTemplateEditor") && (
          <Link href="/dashboard/vorlagen" className={buttonClasses()}>
            Vorlagen für Schritte
          </Link>
        )
      }
    >
      <div
        role="group"
        aria-label="Bereich"
        className="mb-4 flex flex-wrap gap-2"
      >
        {SECTIONS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={open === key}
            onClick={() => {
              setOpen(key);
              setVisited((before) =>
                before.includes(key) ? before : [...before, key]
              );
            }}
            className={`min-h-[44px] rounded-full border px-4 text-sm font-medium ${focusRing} ${
              open === key
                ? "border-cyan-700 bg-cyan-700 text-white"
                : "border-gray-300 bg-white text-gray-800 hover:border-gray-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {SECTIONS.map(
        ({ key, Content }) =>
          visited.includes(key) && (
            <div key={key} hidden={open !== key}>
              <Content />
            </div>
          )
      )}
    </PageShell>
  );
};

export default SettingsPage;
