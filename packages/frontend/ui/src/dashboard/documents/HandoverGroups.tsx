import type { HandoverGroupView } from "@com.synergy/frontend-backend-dashboard/documents/handover";
import { orderFileUrl } from "@com.synergy/frontend-backend-dashboard/orders/orderFiles";
import { Download } from "lucide-react";
import { buttonClasses, linkClasses } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { fileSizeLabel } from "../submits/assets/assetDisplay";
import { useT } from "../shared/language/useT";

/** The Abschlussmappe group by group; every file opens and downloads alone. */
export const HandoverGroups = ({
  submitId,
  groups,
  showMissing = false,
}: {
  submitId: string;
  groups: readonly HandoverGroupView[];
  showMissing?: boolean;
}) => {
  const t = useT();
  return (
    <div className="space-y-3">
      {groups
        .filter(
          ({ files, isMissing }) =>
            files.length > 0 || (showMissing && isMissing)
        )
        .map(({ key, label, files, isMissing }) => (
          <section key={key}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              {t(label)}
              {isMissing && (
                <StatusBadge tone="warning">{t("Fehlt noch")}</StatusBadge>
              )}
            </h3>
            <ul>
              {files.map((file) => {
                const ref = {
                  submitId,
                  kind: "handover" as const,
                  filePath: file.filePath,
                };
                return (
                  <li
                    key={file.filePath}
                    className="flex items-center justify-between gap-2"
                  >
                    <a
                      href={orderFileUrl(ref)}
                      target="_blank"
                      rel="noreferrer"
                      className={`min-w-0 break-words py-2 ${linkClasses}`}
                    >
                      {file.name}
                      {file.size ? (
                        <span className="ml-2 text-sm font-normal text-gray-600">
                          {t(fileSizeLabel(file.size))}
                        </span>
                      ) : null}
                    </a>
                    <a
                      href={orderFileUrl(ref, { download: true })}
                      className={buttonClasses("quiet", "shrink-0 !px-3")}
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">
                        {t(`${file.name} herunterladen`)}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </div>
  );
};

export default HandoverGroups;
