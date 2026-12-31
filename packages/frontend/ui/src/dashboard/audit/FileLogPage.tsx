"use client";

import { useGetFileLogQuery } from "@com.synergy/frontend-backend-dashboard/api/fileLog";
import type {
  FileLogChoice,
  FileLogRow,
} from "@com.synergy/frontend-backend-dashboard/storage/fileLog";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ActionButton, QueryState } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { Card } from "../shared/page/Card";
import { linkClasses } from "../shared/page/classes";
import { PageShell } from "../shared/page/PageShell";
import { formatAuditDate } from "./auditDisplay";

/** What the list is narrowed down to; the names are for the page. */
interface Chosen {
  project: { id: string; name: string } | null;
  person: { id: string; name: string } | null;
}

const Row = ({
  row,
  onChoose,
}: {
  row: FileLogRow;
  onChoose: (chosen: Partial<Chosen>) => void;
}) => (
  <li className="py-3 text-sm">
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
      <p className="min-w-0 break-words text-gray-900">
        <button
          type="button"
          onClick={() =>
            onChoose({ person: { id: row.personId, name: row.person } })
          }
          title={`Nur ${row.person} zeigen`}
          className={linkClasses}
        >
          {row.person}
        </button>{" "}
        hat <strong className="font-medium">{row.fileName}</strong>{" "}
        {row.action === "download" ? "heruntergeladen" : "angesehen"}
        {row.count > 1 && ` (${row.count}-mal an diesem Tag)`}
      </p>
      <p className="shrink-0 text-gray-600">{formatAuditDate(row.lastAt)}</p>
    </div>
    <p className="break-words text-gray-600">
      {row.place}
      {row.submitId && row.project && (
        <>
          {" · "}
          <Link
            href={`/dashboard/submits/${row.submitId}`}
            className={linkClasses}
          >
            {row.project}
          </Link>
        </>
      )}
    </p>
  </li>
);

/** One part of the list; the last one offers the next. */
const Part = ({
  choice,
  isLast,
  onOlder,
  onChoose,
}: {
  choice: FileLogChoice;
  isLast: boolean;
  onOlder: (before: string) => void;
  onChoose: (chosen: Partial<Chosen>) => void;
}) => {
  const query = useGetFileLogQuery(choice);
  const data = query.data?.data;
  if (!data) {
    return (
      <li className="py-3">
        <QueryState
          query={query}
          failed="Das Protokoll konnte nicht geladen werden."
        />
      </li>
    );
  }
  return (
    <>
      {!choice.before && !data.rows.length && (
        <li className="py-3 text-sm text-gray-600">
          In den letzten 90 Tagen wurde nichts geöffnet.
        </li>
      )}
      {data.rows.map((row) => (
        <Row key={row._id} row={row} onChoose={onChoose} />
      ))}
      {isLast && data.hasMore && (
        <li className="pt-3">
          <ActionButton
            variant="secondary"
            onClick={() => onOlder(data.rows[data.rows.length - 1]._id)}
          >
            Ältere anzeigen
          </ActionButton>
        </li>
      )}
    </>
  );
};

const FileLog = () => {
  const given = useSearchParams().get("projekt");
  const [chosen, setChosen] = useState<Chosen>({
    project: given ? { id: given, name: "dieses Projekt" } : null,
    person: null,
  });
  const [older, setOlder] = useState<string[]>([]);
  const choose = (change: Partial<Chosen>) => {
    setOlder([]);
    setChosen((before) => ({ ...before, ...change }));
  };
  const choice = {
    project: chosen.project?.id,
    person: chosen.person?.id,
  };
  return (
    <Card title="Geöffnete Dateien">
      <div className="flex flex-wrap gap-2">
        {(["project", "person"] as const).map((key) => {
          const entry = chosen[key];
          return (
            entry && (
              <button
                key={key}
                type="button"
                onClick={() => choose({ [key]: null })}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-gray-100 px-3 text-sm text-gray-900 hover:bg-gray-200"
              >
                Nur {entry.name}
                <X className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">, wieder alle zeigen</span>
              </button>
            )
          );
        })}
      </div>
      <ul className="divide-y divide-gray-200">
        {[undefined, ...older].map((before, index) => (
          <Part
            key={`${choice.project}-${choice.person}-${before}`}
            choice={{ ...choice, before }}
            isLast={index === older.length}
            onOlder={(last) => setOlder((list) => [...list, last])}
            onChoose={choose}
          />
        ))}
      </ul>
    </Card>
  );
};

/** /dashboard/protokoll/dateien, for admins. */
export const FileLogPage = () => (
  <PageShell
    title="Wer hat welche Datei geöffnet?"
    intro="Je Person, Datei und Tag ein Eintrag. Nach 90 Tagen verschwindet er von selbst."
    action={
      <Link href="/dashboard/protokoll" className={linkClasses}>
        Änderungsprotokoll
      </Link>
    }
  >
    <FeatureGate feature="fileLog" allowed={({ isAdmin }) => isAdmin}>
      <FileLog />
    </FeatureGate>
  </PageShell>
);

export default FileLogPage;
