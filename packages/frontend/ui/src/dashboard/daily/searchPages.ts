/**
 * Pages, settings and functions for „Suche“ — pure. They are found in the
 * browser: the lists are there anyway, and say who may see what.
 */
import type { SearchHit } from "@com.synergy/frontend-backend-dashboard/daily/search";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";
import {
  featureDefinition,
  FEATURE_KEYS,
  type FeatureKey,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  foldText,
  textMatches,
} from "@com.synergy/frontend-backend-dashboard/platform/searchText";
import { PERSONAL_SECTIONS } from "../personal/sections";
import { SETTINGS_SECTIONS } from "../settings/sections";
import { dashboardMenu } from "../shared/layout/menu";
import { visibleSections } from "../shared/sections/section";
import type { Viewer } from "../shared/viewer";
import { helpTopics, textOf } from "./help/topics";

const SETTINGS = "/dashboard/einstellungen";
const FUNCTIONS = `${SETTINGS}/funktionen`;

export function findPages(
  query: string,
  viewer: Viewer,
  isOn: (feature: FeatureKey) => boolean,
  t: Translate = asWritten
): SearchHit[] {
  const page = (
    path: string,
    title: string,
    detail: string,
    about = ""
  ): SearchHit & { about: string } => ({
    kind: "setting",
    id: `${path}#${title}`,
    title: t(title),
    detail: t(detail),
    path,
    at: "",
    about,
  });
  const { main, office } = dashboardMenu(viewer, isOn);
  const settings = visibleSections(SETTINGS_SECTIONS, viewer, isOn);
  const pages = [
    ...[...main, ...office].map(({ href, label }) =>
      page(href, label, "Seite")
    ),
    ...settings.map(({ key, name, description }) =>
      page(`${SETTINGS}/${key}`, name, "Einstellungen", t(description))
    ),
    ...visibleSections(PERSONAL_SECTIONS, viewer, isOn).map(
      ({ key, name, description }) =>
        page(
          `/dashboard/ich/${key}`,
          name,
          "Persönliche Einstellungen",
          t(description)
        )
    ),
    ...(isOn("helpPages")
      ? helpTopics(viewer, isOn).map((topic) =>
          page(
            `/dashboard/hilfe/${topic.key}`,
            topic.title,
            "Hilfe",
            textOf(topic, isOn, t).join(" ")
          )
        )
      : []),
    // The switches themselves: also those that are off.
    ...(settings.some(({ key }) => key === "funktionen")
      ? FEATURE_KEYS.map((key) => {
          const { name, description } = featureDefinition(key);
          return page(
            FUNCTIONS,
            name,
            "Einstellungen, Funktionen",
            t(description)
          );
        })
      : []),
  ];
  const wanted = foldText(query.trim());
  const starts = ({ title }: SearchHit) => foldText(title).startsWith(wanted);
  return pages
    .filter(({ title, about }) => textMatches(query, [title, about]))
    .sort((a, b) => Number(starts(b)) - Number(starts(a)))
    .map(({ about: _about, ...hit }) => hit);
}
