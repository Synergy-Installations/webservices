/**
 * Pages made of sections with a list of them at the side: „Einstellungen“,
 * „Betreiber“ and „Persönliche Einstellungen“. Each section is one file next
 * to its list (settings/sections, operator/sections, personal/sections), so
 * that two people never change the same one. Pure, no React.
 */
import type { ComponentType } from "react";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import type { Viewer } from "../viewer";

export interface Section {
  /** Last part of the address: /dashboard/einstellungen/<key>. */
  key: string;
  name: string;
  /** One sentence: what can be done here. */
  description: string;
  /** Who sees it. The routes behind it check the rights themselves. */
  allowed: (viewer: Viewer) => boolean;
  /** Only while this function is switched on. */
  feature?: FeatureKey;
  /** Instead: as long as one of these is, because it has several parts. */
  oneOf?: readonly FeatureKey[];
  /**
   * What stands there, loaded when it is opened: `lazy(() => import(…))`.
   * Without it nothing is built yet: the section says so while its function
   * is on, and is not there if it has none.
   */
  Content?: ComponentType;
}

export const visibleSections = (
  sections: readonly Section[],
  viewer: Viewer,
  isOn: (feature: FeatureKey) => boolean
): Section[] =>
  sections.filter(
    ({ allowed, feature, oneOf, Content }) =>
      allowed(viewer) &&
      (oneOf ? oneOf.some(isOn) : feature ? isOn(feature) : !!Content)
  );

/**
 * The section an address belongs to: the first one if the address names
 * none, null if this person has no such section. `isDeeper` for a page below
 * a section (/dashboard/betreiber/firmen/<id>).
 */
export function sectionAt(
  path: string,
  base: string,
  visible: readonly Section[]
): { section: Section | null; isDeeper: boolean } {
  const [key, ...rest] = path.slice(base.length).split("/").filter(Boolean);
  const section = key ? visible.find((entry) => entry.key === key) : visible[0];
  return { section: section ?? null, isDeeper: !!section && rest.length > 0 };
}
