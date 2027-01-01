"use client";

import type {
  MaterialInput,
  MaterialListView,
  MaterialRow,
} from "@com.synergy/frontend-backend-dashboard/api/materialList";
import { MATERIAL_LIMITS } from "@com.synergy/frontend-backend-dashboard/material/billOfMaterials";
import {
  Unit,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import { FOR_THE_PROJECT } from "@com.synergy/frontend-backend-dashboard/material/serviceMaterial";
import { MATERIAL_TEXT_LIMITS } from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import { useId, useRef, useState } from "react";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { typedAmount } from "./materialDisplay";
import { useT } from "../shared/language/useT";

const EMPTY: MaterialInput = {
  name: "",
  quantity: "",
  unit: "piece",
  dealer: "",
  note: "",
};

const typed = (row: MaterialRow): MaterialInput => ({
  name: row.name,
  quantity: typedAmount(row.quantity),
  unit: row.unit,
  dealer: row.dealer,
  note: row.note,
  ...(row.service ? { service: row.service } : {}),
});

/** What these services usually need; one tap fills in the fields below. */
const UsualMaterial = ({
  services,
  onChoose,
}: {
  services: NonNullable<MaterialListView["services"]>;
  onChoose: (input: Partial<MaterialInput>) => void;
}) => {
  const t = useT();
  const shown = services.filter(({ usual }) => usual?.length);
  if (!shown.length) return null;
  return (
    <div className="mb-4 space-y-3">
      {shown.map(({ key, name, usual = [] }) => (
        <div key={key}>
          <p className="mb-1 text-sm font-medium text-gray-900">
            {t(`Üblich für „${name}“`)}
          </p>
          <div className="flex flex-wrap gap-2">
            {usual.map((material) => (
              <button
                key={material.name}
                type="button"
                onClick={() =>
                  onChoose({
                    name: material.name,
                    unit: material.unit,
                    quantity:
                      material.quantity === null
                        ? ""
                        : typedAmount(material.quantity),
                    service: key,
                  })
                }
                className={buttonClasses("secondary", "text-left")}
              >
                {material.name}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

/** One line of the material list: new or to change. */
export const MaterialForm = ({
  row,
  dealers,
  services = [],
  isSaving,
  onSave,
  onClose,
}: {
  row?: MaterialRow;
  dealers: readonly string[];
  services?: NonNullable<MaterialListView["services"]>;
  isSaving: boolean;
  /** Says whether it was saved; what was typed stays if not. */
  onSave: (input: MaterialInput) => Promise<boolean>;
  onClose: () => void;
}) => {
  const t = useT();
  const [input, setInput] = useState<MaterialInput>(row ? typed(row) : EMPTY);
  const first = useRef<HTMLInputElement>(null);
  const dealerList = useId();
  const set = (change: Partial<MaterialInput>) =>
    setInput((before) => ({ ...before, ...change }));

  return (
    <form
      className="rounded-lg bg-gray-50 p-3 sm:p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!(await onSave(input)) || row) return;
        // The next line usually comes from the same dealer.
        setInput({
          ...EMPTY,
          dealer: input.dealer,
          ...(input.service ? { service: input.service } : {}),
        });
        first.current?.focus();
      }}
    >
      {!row && (
        <UsualMaterial
          services={services}
          onChoose={(chosen) => {
            set(chosen);
            first.current?.focus();
          }}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-6">
        <label className="block text-sm font-medium text-gray-900 sm:col-span-4">
          <span className="mb-1 block">{t("Was wird gebraucht?")}</span>
          <input
            ref={first}
            type="text"
            autoFocus
            required
            value={input.name}
            maxLength={MATERIAL_LIMITS.name}
            onChange={(event) => set({ name: event.target.value })}
            className={inputClasses}
          />
        </label>
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <label className="block text-sm font-medium text-gray-900">
            <span className="mb-1 block">{t("Menge")}</span>
            <input
              type="text"
              inputMode="decimal"
              required
              value={input.quantity}
              onChange={(event) => set({ quantity: event.target.value })}
              className={inputClasses}
            />
          </label>
          <label className="block text-sm font-medium text-gray-900">
            <span className="mb-1 block">{t("Einheit")}</span>
            <select
              value={input.unit}
              onChange={(event) => set({ unit: event.target.value as Unit })}
              className={inputClasses}
            >
              {(Object.keys(UNITS) as Unit[]).map((unit) => (
                <option key={unit} value={unit}>
                  {t(UNITS[unit])}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium text-gray-900 sm:col-span-3">
          <span className="mb-1 block">{t("Händler")}</span>
          <input
            type="text"
            list={dealerList}
            value={input.dealer}
            maxLength={MATERIAL_TEXT_LIMITS.dealer}
            onChange={(event) => set({ dealer: event.target.value })}
            className={inputClasses}
          />
          <datalist id={dealerList}>
            {dealers.map((dealer) => (
              <option key={dealer} value={dealer} />
            ))}
          </datalist>
        </label>
        <label className="block text-sm font-medium text-gray-900 sm:col-span-3">
          <span className="mb-1 block">{t("Notiz")}</span>
          <input
            type="text"
            value={input.note}
            maxLength={MATERIAL_TEXT_LIMITS.note}
            onChange={(event) => set({ note: event.target.value })}
            className={inputClasses}
          />
        </label>
        {services.length > 1 && (
          <label className="block text-sm font-medium text-gray-900 sm:col-span-3">
            <span className="mb-1 block">{t("Gehört zu")}</span>
            <select
              value={
                services.some(({ key }) => key === input.service)
                  ? input.service
                  : ""
              }
              onChange={(event) => set({ service: event.target.value })}
              className={inputClasses}
            >
              <option value="">{t(FOR_THE_PROJECT)}</option>
              {services.map(({ key, name }) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="mt-2 text-sm text-gray-600">
        {t("Händler und Notiz sieht auch das Montageteam. Bitte keine Preise.")}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isSaving}
          className={buttonClasses("primary")}
        >
          {t(row ? "Speichern" : "Hinzufügen")}
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t(row ? "Abbrechen" : "Fertig")}
        </button>
      </div>
    </form>
  );
};

export default MaterialForm;
