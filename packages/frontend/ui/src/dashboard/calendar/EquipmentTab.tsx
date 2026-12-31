"use client";

import { useId, useState } from "react";
import {
  useAddEquipmentMutation,
  useGetEquipmentQuery,
  useUpdateEquipmentMutation,
} from "@com.synergy/frontend-backend-dashboard/bookingApi";
import {
  EQUIPMENT_COLOR,
  EQUIPMENT_EXAMPLES,
  EquipmentEntry,
  MAX_EQUIPMENT_NAME,
} from "@com.synergy/frontend-backend-dashboard/calendar/equipmentList";
import { Card } from "../shared/page/Card";
import {
  buttonClasses,
  inputClasses,
  linkClasses,
} from "../shared/page/classes";
import { Switch } from "../shared/page/Switch";
import { bookingProblem } from "./bookingTexts";
import { useT } from "../shared/language/useT";

const FAILED = "Nicht gespeichert. Bitte versuchen Sie es noch einmal.";
const colorClasses =
  "h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-gray-400 bg-white p-1";

/** „Geräte“: Gerüst, Leiterlift, Kran, Anhänger. */
export const EquipmentTab = () => {
  const t = useT();
  const { data, isLoading, isError, refetch } = useGetEquipmentQuery();
  const equipment = data?.data ?? [];
  return (
    <Card title={t("Geräte")}>
      <p className="mb-3 max-w-prose text-sm text-gray-600">
        {t(
          "Beim Planen auswählbar, jedes Gerät einmal am Tag. Haben Sie zwei Gerüste, legen Sie „Gerüst 1“ und „Gerüst 2“ an."
        )}
      </p>
      {isLoading ? (
        <p role="status" className="text-sm text-gray-600">
          {t("Geräte werden geladen…")}
        </p>
      ) : isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("Die Geräte konnten nicht geladen werden.")}{" "}
          <button
            type="button"
            onClick={() => refetch()}
            className={linkClasses}
          >
            {t("Noch einmal versuchen")}
          </button>
        </p>
      ) : (
        <>
          {equipment.length === 0 && (
            <p className="text-sm text-gray-600">
              {t("Noch keine Geräte angelegt.")}
            </p>
          )}
          <ul className="divide-y divide-gray-100">
            {equipment.map((entry) => (
              <EquipmentRow
                key={`${entry._id}${entry.name}${entry.color}`}
                entry={entry}
              />
            ))}
          </ul>
          <NewEquipment names={equipment.map((entry) => entry.name)} />
        </>
      )}
    </Card>
  );
};

const EquipmentRow = ({ entry }: { entry: EquipmentEntry }) => {
  const t = useT();
  const [update, { isLoading }] = useUpdateEquipmentMutation();
  const [name, setName] = useState(entry.name);
  const [color, setColor] = useState(entry.color);
  const [problem, setProblem] = useState<string | null>(null);
  const switchId = useId();
  const isChanged = name.trim() !== entry.name || color !== entry.color;

  const save = async (change: Partial<EquipmentEntry>) => {
    setProblem(null);
    const result = await update({ id: entry._id, ...change });
    if ("error" in result) setProblem(bookingProblem(result.error, FAILED));
  };

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          value={color}
          aria-label={t(`Farbe von ${entry.name}`)}
          onChange={(event) => setColor(event.target.value)}
          className={colorClasses}
        />
        <input
          type="text"
          value={name}
          maxLength={MAX_EQUIPMENT_NAME}
          aria-label={t(`Name von ${entry.name}`)}
          onChange={(event) => setName(event.target.value)}
          className={`${inputClasses} !w-auto min-w-0 flex-1`}
        />
        <span className="flex items-center gap-2">
          <span id={switchId} className="text-sm text-gray-700">
            {t("Aktiv")}
          </span>
          <Switch
            on={entry.active}
            onChange={(active) => save({ active })}
            labelledBy={switchId}
          />
        </span>
        {isChanged && (
          <button
            type="button"
            disabled={isLoading || !name.trim()}
            onClick={() => save({ name, color })}
            className={buttonClasses("secondary")}
          >
            {t("Speichern")}
          </button>
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </li>
  );
};

const NewEquipment = ({ names }: { names: string[] }) => {
  const t = useT();
  const [add, { isLoading }] = useAddEquipmentMutation();
  const [name, setName] = useState("");
  const [color, setColor] = useState(EQUIPMENT_COLOR);
  const [problem, setProblem] = useState<string | null>(null);
  const listId = useId();
  const nameId = useId();
  return (
    <form
      className="mt-3 border-t border-gray-100 pt-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setProblem(null);
        const result = await add({ name, color });
        if ("error" in result) {
          setProblem(bookingProblem(result.error, FAILED));
        } else setName("");
      }}
    >
      <label
        htmlFor={nameId}
        className="mb-1 block text-sm font-medium text-gray-900"
      >
        {t("Neues Gerät")}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="color"
          value={color}
          aria-label={t("Farbe des neuen Geräts")}
          onChange={(event) => setColor(event.target.value)}
          className={colorClasses}
        />
        <input
          id={nameId}
          type="text"
          list={listId}
          value={name}
          maxLength={MAX_EQUIPMENT_NAME}
          onChange={(event) => setName(event.target.value)}
          className={`${inputClasses} !w-auto min-w-0 flex-1`}
        />
        <datalist id={listId}>
          {EQUIPMENT_EXAMPLES.filter((example) => !names.includes(example)).map(
            (example) => (
              <option key={example} value={example} />
            )
          )}
        </datalist>
        <button
          type="submit"
          disabled={isLoading || !name.trim()}
          className={buttonClasses("primary")}
        >
          {t("Hinzufügen")}
        </button>
      </div>
      {problem && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {t(problem)}
        </p>
      )}
    </form>
  );
};

export default EquipmentTab;
