"use client";

import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { EmptyState } from "../shared/page/EmptyState";
import { linkClasses } from "../shared/page/classes";
import { useT } from "../shared/language/useT";

/**
 * Shows a page, tab or part only if its function is switched on:
 *
 *   <FeatureGate feature="offers" allowed={canSeePrices}>…</FeatureGate>
 *
 * With several functions one of them is enough. `allowed` adds the rights of
 * the user. Give `fallback={null}` for a part of a page that should simply
 * be missing. Cosmetic: the routes check switch and rights themselves.
 */
export const FeatureGate = ({
  feature,
  allowed = true,
  fallback,
  children,
}: {
  feature: FeatureKey | readonly FeatureKey[];
  allowed?: boolean | ((access: ReturnType<typeof useAccess>) => boolean);
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) => {
  const t = useT();
  const access = useAccess();
  const { isLoading, isOn } = useFeatures();
  const wanted = typeof feature === "string" ? [feature] : feature;

  if (isLoading) {
    return fallback === undefined ? (
      <p role="status" className="px-4 py-8 text-sm text-gray-600">
        {t("Wird geladen…")}
      </p>
    ) : (
      <>{fallback}</>
    );
  }
  const mayOpen = typeof allowed === "function" ? allowed(access) : allowed;
  if (mayOpen && wanted.some(isOn)) return <>{children}</>;
  if (fallback !== undefined) return <>{fallback}</>;
  return (
    <EmptyState
      title={t("Diese Seite ist nicht verfügbar")}
      action={
        <Link href="/dashboard" className={linkClasses}>
          {t("Alle Anfragen")}
        </Link>
      }
    >
      {t(
        access.isAdmin
          ? "Die Funktion ist unter „Einstellungen“ ausgeschaltet."
          : "Sie ist ausgeschaltet oder nicht für Sie freigegeben."
      )}
    </EmptyState>
  );
};

export default FeatureGate;
