"use client";

import { useState } from "react";
import { audienceChoices } from "@com.synergy/frontend-backend-dashboard/builder/audiences";
import {
  emptyList,
  EVERYONE,
  isSameList,
  type ListAudience,
  type ListKey,
  LISTS,
} from "@com.synergy/frontend-backend-dashboard/builder/lists";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import { AskFirst } from "../calendar/AskFirst";
import { SaveRow } from "../settings/SaveRow";
import { SettingsLoading } from "../settings/SettingsLoading";
import {
  dashboardMenu,
  isOfficeEntry,
  MENU_ENTRIES,
} from "../shared/layout/menu";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { visibleSubmitTabs } from "../submits/tabs/submitTabs";
import { ArrangeList } from "./ArrangeList";
import { ChoiceBar } from "./ChoiceBar";
import { HOME_TILES, visibleTiles } from "./homeTiles";
import { HomePreview } from "./HomePreview";
import { sampleViewer } from "./sampleViewers";
import { useOwnRoles } from "./useOwnRoles";
import { useSetupDraft } from "./useSetupDraft";
import { WithPreview } from "./WithPreview";

const LIST_CHOICES = (Object.keys(LISTS) as ListKey[]).map((key) => ({
  key,
  name: LISTS[key],
}));

/** „Menü und Startseite“: names, order and what is shown, for each role. */
export const MenuEditor = () => {
  const draft = useSetupDraft("menu");
  const roles = useOwnRoles();
  const { me } = useAccess();
  const { isOn } = useFeatures();
  const [list, setList] = useState<ListKey>("menu");
  const [role, setRole] = useState<ListAudience>(EVERYONE);
  const { value } = draft;
  if (!value || !me) return <SettingsLoading query={draft.query} />;

  const own = value[list][role];
  const setup = own ?? value[list][EVERYONE] ?? emptyList();
  const setArrangement = (next: typeof own) => {
    const { [role]: _old, ...others } = value[list];
    draft.change({
      ...value,
      [list]: next ? { ...others, [role]: next } : others,
    });
  };
  const change = (next: typeof setup) =>
    // Nothing special for everyone: as in the program.
    setArrangement(
      role === EVERYONE && isSameList(next, emptyList()) ? undefined : next
    );

  // Only what somebody with this role can see at all.
  const { viewer, tabs } = sampleViewer(role, me.company, roles);
  const menu = dashboardMenu(viewer, isOn);
  const visibleMenu = [...menu.main, ...menu.office].map(({ key }) => key);
  const tiles = visibleTiles(viewer, isOn, null, null);
  const groups: { title: string; entries: { key: string; label: string }[] }[] =
    list === "menu"
      ? [
          {
            title: "Oben",
            entries: MENU_ENTRIES.filter(
              ({ key }) => visibleMenu.includes(key) && !isOfficeEntry(key)
            ),
          },
          {
            title: "Unter „Verwaltung“",
            entries: MENU_ENTRIES.filter(
              ({ key }) => visibleMenu.includes(key) && isOfficeEntry(key)
            ),
          },
        ]
      : list === "tabs"
        ? [{ title: LISTS.tabs, entries: visibleSubmitTabs(tabs, isOn) }]
        : [
            {
              title: LISTS.home,
              entries: HOME_TILES.filter(({ key }) =>
                tiles.some((tile) => tile.key === key)
              ),
            },
          ];

  const choices = [
    { key: EVERYONE, name: "Alle" },
    ...audienceChoices(roles),
  ] as { key: ListAudience; name: string }[];
  const roleName = choices.find(({ key }) => key === role)?.name ?? "";

  return (
    <>
      <ChoiceBar
        label="Was Sie anpassen"
        choices={LIST_CHOICES}
        value={list}
        onChange={setList}
      />
      <label className="mb-4 block max-w-xs text-sm font-medium text-gray-900">
        Für wen
        <select
          value={role}
          onChange={(event) => setRole(event.target.value as ListAudience)}
          className={`mt-1 font-normal ${inputClasses}`}
        >
          {choices.map(({ key, name }) => (
            <option key={key} value={key}>
              {name}
              {key !== EVERYONE && value[list][key] ? " (eigene)" : ""}
            </option>
          ))}
        </select>
      </label>
      <WithPreview
        previewTitle={`So sieht es aus: ${roleName}`}
        preview={
          list === "home" ? (
            <HomePreview tiles={visibleTiles(viewer, isOn, setup, null)} />
          ) : list === "tabs" ? (
            <TabsPreview
              labels={visibleSubmitTabs(tabs, isOn, setup).map(
                ({ label }) => label
              )}
            />
          ) : (
            <MenuPreview menu={dashboardMenu(viewer, isOn, setup)} />
          )
        }
      >
        {role !== EVERYONE && !own && (
          <p className="mb-3 text-sm text-gray-600">
            Noch wie für alle. Sobald Sie hier etwas ändern, gilt für „
            {roleName}“ die eigene Anordnung.
          </p>
        )}
        <div className="flex flex-col gap-5">
          {groups
            .filter(({ entries }) => entries.length > 0)
            .map(({ title, entries }) => (
              <div key={title}>
                {groups.length > 1 && (
                  <h3 className="mb-2 text-sm font-semibold text-gray-900">
                    {title}
                  </h3>
                )}
                <ArrangeList
                  title={title}
                  list={list}
                  entries={entries}
                  setup={setup}
                  errors={draft.errors}
                  canRename={list !== "home"}
                  onChange={change}
                />
              </div>
            ))}
        </div>
      </WithPreview>
      <SaveRow {...draft.row}>
        {own && (
          <AskFirst
            className={buttonClasses("quiet")}
            question={
              role === EVERYONE
                ? "Alles wieder wie im Programm?"
                : `Für „${roleName}“ wieder wie für alle?`
            }
            yes="Ja, zurücksetzen"
            onYes={() => setArrangement(undefined)}
          >
            Auf Standard zurücksetzen
          </AskFirst>
        )}
      </SaveRow>
    </>
  );
};

const MenuPreview = ({
  menu: { main, office },
}: {
  menu: ReturnType<typeof dashboardMenu>;
}) => (
  <div className="flex flex-col gap-3 text-sm">
    {[main, office].map(
      (entries, index) =>
        entries.length > 0 && (
          <div key={index}>
            {index === 1 && (
              <p className="mb-1 font-medium text-gray-600">Verwaltung</p>
            )}
            <ul className="rounded-lg bg-white p-1 shadow-sm">
              {entries.map(({ key, label, icon: Icon }) => (
                <li
                  key={key}
                  className="flex items-center gap-2 px-2 py-1.5 text-gray-900"
                >
                  <Icon
                    className="h-4 w-4 shrink-0 text-gray-500"
                    aria-hidden="true"
                  />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        )
    )}
  </div>
);

const TabsPreview = ({ labels }: { labels: string[] }) => (
  <ul className="flex flex-wrap gap-x-4 border-b border-gray-200 bg-white px-3 text-sm">
    {labels.map((label, index) => (
      <li
        key={label}
        className={`border-b-[3px] py-2 ${
          index === 0
            ? "border-synergy-light-blue font-semibold text-cyan-800"
            : "border-transparent text-gray-600"
        }`}
      >
        {label}
      </li>
    ))}
  </ul>
);

export default MenuEditor;
