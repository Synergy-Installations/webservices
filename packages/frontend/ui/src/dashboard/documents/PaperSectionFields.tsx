"use client";

import type {
  PaperField,
  PaperSection,
} from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import { PAPER_LIMITS } from "@com.synergy/frontend-backend-dashboard/documents/papers";
import {
  type ProjectFile,
  projectFileUrl,
} from "@com.synergy/frontend-backend-dashboard/documents/projectFiles";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { ImagePlus, X } from "lucide-react";
import { useState } from "react";
import { FileImage } from "../shared/files/FileImage";
import { Card } from "../shared/page/Card";
import {
  buttonClasses,
  focusRing,
  inputClasses,
  linkClasses,
} from "../shared/page/classes";
import type { EditedPhoto } from "./paperEdit";
import { PhotoPicker } from "./PhotoPicker";
import { useT } from "../shared/language/useT";

const FieldInput = ({
  field,
  isAlone,
  title,
  value,
  suggested,
  onChange,
}: {
  field: PaperField;
  /** The title of the section says it already. */
  isAlone: boolean;
  title: string;
  value: string;
  /** "" if the project knows nothing (new). */
  suggested: string;
  onChange: (value: string) => void;
}) => {
  const t = useT();
  const common = {
    value,
    placeholder: field.placeholder,
    className: inputClasses,
    "aria-label": isAlone ? title : undefined,
  };
  // A text somebody wrote is not measured against the project.
  const isOutdated =
    !!suggested &&
    suggested !== value &&
    !((field.drafted || field.isStart) && value);
  return (
    <div>
      <label className="block text-sm font-medium text-gray-900">
        {!isAlone && <span className="mb-1 block">{t(field.label)}</span>}
        {field.kind === "line" ? (
          <input
            type="text"
            {...common}
            maxLength={PAPER_LIMITS.line}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <textarea
            {...common}
            rows={Math.min(12, Math.max(3, value.split("\n").length + 1))}
            maxLength={PAPER_LIMITS.text}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </label>
      {field.kind === "list" && (
        <p className="mt-1 text-sm text-gray-600">
          {t("Eine Zeile je Eintrag.")}
        </p>
      )}
      {isOutdated && (
        <p className="mt-1 text-sm text-gray-600">
          {t("Im Projekt steht:")}{" "}
          <span className="line-clamp-2 whitespace-pre-line break-words text-gray-800">
            {suggested}
          </span>
          <button
            type="button"
            onClick={() => onChange(suggested)}
            className={`min-h-[44px] ${linkClasses}`}
          >
            {t("Übernehmen")}
          </button>
        </p>
      )}
    </div>
  );
};

/** One section of a paper: its fields and, where it fits, photos. */
export const PaperSectionFields = ({
  submitId,
  paperId,
  section,
  values,
  suggested,
  photos,
  files,
  onValue,
  onPhotos,
}: {
  submitId: string;
  paperId: string;
  section: PaperSection;
  values: Record<string, string>;
  suggested: Record<string, string>;
  /** All photos of the paper. */
  photos: readonly EditedPhoto[];
  files: readonly ProjectFile[];
  onValue: (key: string, value: string) => void;
  onPhotos: (photos: EditedPhoto[]) => void;
}) => {
  const t = useT();
  const [isPicking, setIsPicking] = useState(false);
  const own = photos.filter((photo) => photo.section === section.key);
  const isChosen = (filePath: string) =>
    photos.some((photo) => photo.filePath === filePath);
  const urlOf = (filePath: string) => {
    const file = files.find((other) => other.filePath === filePath);
    return file
      ? projectFileUrl(submitId, file)
      : orderFileUrl({ submitId, kind: "paper", itemId: paperId, filePath });
  };

  return (
    <Card title={t(section.title)}>
      <div className="space-y-3">
        {section.fields.map((field) => (
          <FieldInput
            key={field.key}
            field={field}
            isAlone={section.fields.length === 1}
            title={t(section.title)}
            value={values[field.key] ?? ""}
            suggested={t(suggested[field.key] ?? "")}
            onChange={(value) => onValue(field.key, value)}
          />
        ))}
        {own.length > 0 && (
          <ul className="space-y-2">
            {own.map((photo) => (
              <li key={photo.filePath} className="flex items-center gap-3">
                <FileImage
                  file={urlOf(photo.filePath)}
                  className="h-16 w-16 shrink-0 rounded-lg border border-gray-200 bg-gray-100 object-cover"
                />
                <input
                  type="text"
                  value={photo.caption}
                  maxLength={PAPER_LIMITS.caption}
                  placeholder={t("Was sieht man?")}
                  aria-label={t(`Bildtext zu ${photo.name}`)}
                  onChange={(event) =>
                    onPhotos(
                      photos.map((other) =>
                        other === photo
                          ? { ...photo, caption: event.target.value }
                          : other
                      )
                    )
                  }
                  className={inputClasses}
                />
                <button
                  type="button"
                  onClick={() =>
                    onPhotos(photos.filter((other) => other !== photo))
                  }
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-red-700 ${focusRing}`}
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                  <span className="sr-only">
                    {t(`Foto ${photo.name} entfernen`)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {section.photos && (
          <button
            type="button"
            aria-expanded={isPicking}
            onClick={() => setIsPicking(!isPicking)}
            className={buttonClasses("flush")}
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            {t(isPicking ? "Auswahl schließen" : "Fotos auswählen")}
          </button>
        )}
        {isPicking && (
          <PhotoPicker
            submitId={submitId}
            files={files.filter((file) => !isChosen(file.filePath))}
            onPick={(file) =>
              onPhotos([
                ...photos,
                {
                  filePath: file.filePath,
                  name: file.name,
                  caption: "",
                  section: section.key,
                },
              ])
            }
          />
        )}
      </div>
    </Card>
  );
};

export default PaperSectionFields;
