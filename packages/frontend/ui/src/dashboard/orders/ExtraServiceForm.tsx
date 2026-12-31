"use client";

import type {
  ExtraServiceRow,
  Typed,
} from "@com.synergy/frontend-backend-dashboard/api/work";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import {
  EXTRA_LIMITS,
  type ExtraServiceInput,
} from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { useState } from "react";
import { typedAmount } from "../material/materialDisplay";
import { buttonClasses } from "../shared/page/classes";
import { TextArea, TextField } from "./Field";
import { PhotoStrip } from "./PhotoStrip";
import { useT } from "../shared/language/useT";

export type ExtraPhotos = ExtraServiceRow["photos"];

const typed = (
  row?: ExtraServiceRow
): { [Key in keyof ExtraServiceInput]: string } => ({
  day: row?.day ?? todayInVienna(),
  what: row?.what ?? "",
  persons: String(row?.persons ?? 1),
  hours: row ? typedAmount(row.hours) : "",
  material: row?.material ?? "",
  km: row?.km ? typedAmount(row.km) : "",
  performedBy: row?.performedBy ?? "",
});

/** What was done beyond the order: new or to change. */
export const ExtraServiceForm = ({
  submitId,
  row,
  isSaving,
  onSave,
  onClose,
}: {
  submitId: string;
  row?: ExtraServiceRow;
  isSaving: boolean;
  onSave: (
    input: Typed<ExtraServiceInput> & { photos: ExtraPhotos }
  ) => Promise<boolean>;
  onClose: () => void;
}) => {
  const t = useT();
  const [input, setInput] = useState(() => typed(row));
  const [photos, setPhotos] = useState<ExtraPhotos>(row?.photos ?? []);
  const set = (key: keyof ExtraServiceInput) => (value: string) =>
    setInput((before) => ({ ...before, [key]: value }));

  return (
    <form
      className="space-y-3 rounded-lg bg-gray-50 p-3 sm:p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await onSave({ ...input, photos })) onClose();
      }}
    >
      <TextArea
        label={t("Was wurde zusätzlich gemacht?")}
        required
        autoFocus
        value={input.what}
        maxLength={EXTRA_LIMITS.what}
        onChange={set("what")}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <TextField
          label={t("Tag")}
          type="date"
          required
          max={todayInVienna()}
          value={input.day}
          onChange={set("day")}
          className="max-sm:col-span-2"
        />
        <TextField
          label={t("Personen")}
          inputMode="numeric"
          required
          value={input.persons}
          onChange={set("persons")}
        />
        <TextField
          label={t("Stunden je Person")}
          inputMode="decimal"
          value={input.hours}
          onChange={set("hours")}
        />
        <TextField
          label={t("Fahrt (km gesamt)")}
          inputMode="decimal"
          value={input.km}
          onChange={set("km")}
        />
      </div>
      <TextArea
        label={t("Material dafür")}
        rows={2}
        placeholder={t("z. B. 12 m Kabel, 4 Schellen")}
        value={input.material}
        maxLength={EXTRA_LIMITS.material}
        onChange={set("material")}
      />
      <TextField
        label={t("Wer hat es gemacht?")}
        value={input.performedBy}
        maxLength={EXTRA_LIMITS.performedBy}
        onChange={set("performedBy")}
      />
      <PhotoStrip
        submitId={submitId}
        photos={photos}
        urlOf={(filePath) =>
          orderFileUrl({ submitId, kind: "extra", itemId: row?._id, filePath })
        }
        onAdd={
          photos.length < EXTRA_LIMITS.photos
            ? async (photo) => {
                setPhotos((before) => [...before, photo]);
                return true;
              }
            : undefined
        }
        onRemove={(filePath) =>
          setPhotos((before) =>
            before.filter((photo) => photo.filePath !== filePath)
          )
        }
      />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={isSaving}
          className={buttonClasses("primary")}
        >
          {t("Speichern")}
        </button>
        <button
          type="button"
          disabled={isSaving}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
};

export default ExtraServiceForm;
