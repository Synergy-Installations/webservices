"use client";

import { Download } from "lucide-react";
import {
  importUrls,
  useGetImportsQuery,
} from "@com.synergy/frontend-backend-dashboard/api/imports";
import {
  type ImportListEntry,
  isBefore,
  RUN_STATES,
} from "@com.synergy/frontend-backend-dashboard/dataImport/run";
import {
  IMPORT_TARGETS,
  type ImportTarget,
} from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { dayText } from "../billing/texts";
import { ActionButton, ProblemText } from "../offers/fields";
import { SettingsLoading } from "../settings/SettingsLoading";
import { useT } from "../shared/language/useT";
import { useDownload } from "../shared/files/useDownload";
import { Card } from "../shared/page/Card";
import { focusRing } from "../shared/page/classes";
import { StatusBadge } from "../shared/page/StatusBadge";
import { FileDrop } from "./FileDrop";
import { countLines, IMPORT_PAGE, TONES } from "./texts";

/** „Importieren“: new lists in, and what was taken over so far. */
export const ImportSection = () => {
  const t = useT();
  const router = useRouter();
  const query = useGetImportsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const page = query.data?.data;
  if (!page) return <SettingsLoading query={query} />;
  return (
    <div className="flex flex-col gap-4">
      <Card title={t("Neue Liste")}>
        <FileDrop onReady={(id) => router.push(`${IMPORT_PAGE}/${id}`)} />
        <p className="mt-3 max-w-prose text-sm text-gray-600">
          {t(
            "Zuerst sehen Sie eine Vorschau. Gespeichert wird erst, wenn Sie auf „Übernehmen“ drücken, und danach lässt sich alles zurücknehmen. Ihre Kunden bekommen davon keine E-Mails."
          )}
        </p>
      </Card>
      {page.runs.length > 0 && (
        <Card title={t("Bisherige Importe")}>
          <ul className="-mx-2 divide-y divide-gray-100">
            {page.runs.map((run) => (
              <Entry key={run._id} run={run} />
            ))}
          </ul>
        </Card>
      )}
      <Templates targets={page.targets} />
    </div>
  );
};

const Entry = ({ run }: { run: ImportListEntry }) => {
  const t = useT();
  const lines = isBefore(run.state) ? [] : countLines(t, run.counts);
  return (
    <li>
      <Link
        href={`${IMPORT_PAGE}/${run._id}`}
        className={`flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-2 py-2.5 text-sm hover:bg-gray-50 ${focusRing}`}
      >
        <span className="min-w-0 flex-1 basis-56">
          <span className="block break-words font-medium text-gray-900">
            {run.names.join(", ") ||
              run.targets
                .map((target) => t(IMPORT_TARGETS[target].name))
                .join(", ") ||
              t("Import")}
          </span>
          <span className="block text-gray-600">
            {t(dayText(run.createdAt))}
            {run.createdBy && ` · ${run.createdBy}`}
          </span>
          {lines.length > 0 && (
            <span className="block text-gray-600">
              {lines.map(({ name, text }) => `${name}: ${text}`).join(" · ")}
            </span>
          )}
        </span>
        <StatusBadge tone={TONES[run.state]}>
          {t(RUN_STATES[run.state])}
        </StatusBadge>
      </Link>
    </li>
  );
};

const Templates = ({ targets }: { targets: readonly ImportTarget[] }) => {
  const t = useT();
  const { open, isBusy, problem } = useDownload(
    "Die Vorlage konnte nicht geladen werden."
  );
  return (
    <Card title={t("Leere Tabellen zum Ausfüllen")}>
      <p className="mb-3 max-w-prose text-sm text-gray-600">
        {t(
          "Sie haben noch keine Liste? Hier sind Excel-Tabellen mit den passenden Überschriften und einer Beispielzeile. Eigene Listen gehen auch ohne diese Vorlagen."
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {targets.map((target) => (
          <ActionButton
            key={target}
            icon={Download}
            disabled={isBusy}
            onClick={() =>
              open(
                importUrls.template(target),
                `Vorlage ${IMPORT_TARGETS[target].name}.xlsx`
              )
            }
          >
            {t(IMPORT_TARGETS[target].name)}
          </ActionButton>
        ))}
      </div>
      <ProblemText className="mt-3">{t(problem)}</ProblemText>
    </Card>
  );
};

export default ImportSection;
