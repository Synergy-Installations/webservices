"use client";

import {
  paperPdfUrl,
  type PaperView,
  useDecidePaperMutation,
} from "@com.synergy/frontend-backend-dashboard/api/papers";
import { paperDefinition } from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { ArrowLeft, FileText } from "lucide-react";
import { useState } from "react";
import { answerText } from "../orders/answerText";
import { ConfirmRow } from "../orders/ConfirmRow";
import { FileImage } from "../shared/files/FileImage";
import { Card } from "../shared/page/Card";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { useT } from "../shared/language/useT";

/** A paper to read, on the phone without opening the PDF. */
export const PaperReader = ({
  submitId,
  paper,
  onClose,
  onNewVersion,
}: {
  submitId: string;
  paper: PaperView;
  onClose: () => void;
  onNewVersion: () => void;
}) => {
  const t = useT();
  const [decide, { isLoading, error }] = useDecidePaperMutation();
  const [isAsking, setIsAsking] = useState(false);
  const { label, sections, closing } = paperDefinition(
    paper.kind,
    paper.services
  );
  const isReleased = paper.state === "released";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("flush")}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("Alle Unterlagen")}
        </button>
        <h2 className="text-lg font-semibold text-gray-900">{t(label)}</h2>
        <StatusBadge tone={isReleased ? "success" : "warning"}>
          {t(
            isReleased && paper.releasedAt
              ? `Freigegeben am ${formatDay(todayInVienna(new Date(paper.releasedAt)))}`
              : "Entwurf"
          )}
        </StatusBadge>
      </div>
      <a
        href={paperPdfUrl({ submitId, paperId: paper._id })}
        target="_blank"
        rel="noreferrer"
        className={buttonClasses("primary", "max-sm:w-full")}
      >
        <FileText className="h-4 w-4" aria-hidden="true" />
        {t("PDF öffnen")}
      </a>
      {sections.map((section) => {
        const filled = section.fields.filter(({ key }) => paper.values[key]);
        const photos = paper.photos.filter(
          (photo) => photo.section === section.key
        );
        if (!filled.length && !photos.length) return null;
        return (
          <Card key={section.key} title={t(section.title)}>
            <dl className="space-y-2">
              {filled.map(({ key, label: name }) => (
                <div key={key}>
                  <dt
                    className={
                      section.fields.length > 1
                        ? "text-sm text-gray-600"
                        : "sr-only"
                    }
                  >
                    {t(name)}
                  </dt>
                  <dd className="whitespace-pre-line break-words text-gray-900">
                    {paper.values[key]}
                  </dd>
                </div>
              ))}
            </dl>
            {photos.length > 0 && (
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map(({ file, caption }) => {
                  const url = orderFileUrl({
                    submitId,
                    kind: "paper",
                    itemId: paper._id,
                    filePath: file.filePath,
                  });
                  return (
                    <li key={file.filePath}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t(`Foto ${caption || file.name} ansehen`)}
                        className={`block rounded-lg ${focusRing}`}
                      >
                        <FileImage
                          file={url}
                          className="aspect-[4/3] w-full rounded-lg border border-gray-200 bg-gray-100 object-cover"
                          fallback={
                            <span className="text-sm text-gray-600">
                              {file.name}
                            </span>
                          }
                        />
                      </a>
                      {caption && (
                        <p className="mt-1 text-sm text-gray-700">{caption}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        );
      })}
      {closing && <p className="text-sm text-gray-600">{t(closing)}</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t(answerText(error))}
        </p>
      )}
      {isAsking && (
        <ConfirmRow
          question={t("Das Montageteam sieht diese Unterlage dann nicht mehr.")}
          yes={t("Ja, zurückziehen")}
          isBusy={isLoading}
          onNo={() => setIsAsking(false)}
          onYes={async () => {
            const result = await decide({
              submitId,
              paperId: paper._id,
              revision: paper.revision,
              action: "withdraw",
            });
            setIsAsking(false);
            if (!("error" in result)) onClose();
          }}
        />
      )}
      {paper.mayManage && isReleased && !isAsking && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onNewVersion}
            className={buttonClasses("secondary")}
          >
            {t("Neue Fassung schreiben")}
          </button>
          {paper.mayRelease && (
            <button
              type="button"
              onClick={() => setIsAsking(true)}
              className={buttonClasses("quiet")}
            >
              {t("Zurückziehen")}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default PaperReader;
