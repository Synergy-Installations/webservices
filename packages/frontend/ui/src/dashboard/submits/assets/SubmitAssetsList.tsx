"use client";
import { useState } from "react";
import { useUser } from "@clerk/nextjs";
import {
  Download,
  Eye,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ImageIcon,
  Loader2,
  type LucideIcon,
  Trash2,
} from "lucide-react";
import {
  useGetAssetsQuery,
  useDeleteAssetMutation,
} from "@com.synergy/frontend-backend-dashboard/assetApi";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useGetVaultQuery } from "@com.synergy/frontend-backend-dashboard/vaultApi";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import FileUploadVault from "../../shared/file-upload/FileUploadVault";
import { EmptyState } from "../../shared/page/EmptyState";
import { buttonClasses } from "../../shared/page/classes";
import {
  fileKind,
  fileMetaLine,
  isViewable,
  type FileKind,
} from "./assetDisplay";

/* eslint-disable-next-line */
export interface SubmitAssetsListProps {
  params: { id: string; stepId?: string; vaultId?: string };
  /** Shows the field to upload files above the list. */
  editSubmitToggle: boolean;
  setEditSubmitToggle: (editSubmitToggle: boolean) => void;
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
  STORAGE_ZONE_ACCESS_KEY: string | undefined;
}

const KIND_ICONS: Record<FileKind, LucideIcon> = {
  image: ImageIcon,
  pdf: FileText,
  table: FileSpreadsheet,
  file: FileIcon,
};

function download(url: string, file: { name: string; type: string }) {
  fetch(url, { method: "GET", headers: { "Content-Type": file.type } })
    .then((response) => response.blob())
    .then((blob) => {
      const link = document.createElement("a");
      link.href = window.URL.createObjectURL(blob);
      link.setAttribute("download", file.name);
      document.body.appendChild(link);
      link.click();
      link.parentNode?.removeChild(link);
    });
}

/** Picture of the file, or the symbol for what it is. */
const FilePreview = ({
  url,
  kind,
}: {
  url: string;
  kind: FileKind;
}) => {
  const [failed, setFailed] = useState(false);
  if (kind === "image" && !failed) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-12 w-12 shrink-0 rounded-lg border border-gray-200 object-cover"
      />
    );
  }
  const Icon = KIND_ICONS[kind];
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600">
      <Icon className="h-6 w-6" aria-hidden="true" />
    </span>
  );
};

const FileRow = ({
  entry,
  storageZone,
  mayDelete,
  onDelete,
}: {
  entry: any;
  storageZone: string | undefined;
  mayDelete: boolean;
  onDelete: () => Promise<unknown>;
}) => {
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const file = entry.asset;
  const url = `https://${storageZone}.b-cdn.net${file.filePath}`;
  const uploader = entry.createdByUserId;
  const meta = fileMetaLine({
    firstName: uploader?.firstName,
    lastName: uploader?.lastName,
    createdAt: entry.createdAt ?? file.createdAt,
    size: file.size,
  });

  const remove = async () => {
    setIsDeleting(true);
    setFailed(false);
    try {
      await onDelete();
    } catch {
      setFailed(true);
      setIsDeleting(false);
    }
  };

  return (
    <li className="px-3 py-3 sm:px-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <FilePreview url={url} kind={fileKind(file.type, file.name)} />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-gray-900 [overflow-wrap:anywhere]">
              {file.name}
            </p>
            {meta && <p className="text-sm text-gray-600">{meta}</p>}
            {file.status === "uploading" && (
              <p className="text-sm text-gray-600">Wird hochgeladen…</p>
            )}
            {file.status === "error" && (
              <p className="text-sm text-red-700">
                Diese Datei wurde nicht richtig hochgeladen.
              </p>
            )}
          </div>
        </div>
        {!isAsking && (
          <div className="flex shrink-0 flex-wrap gap-2 pl-[60px] sm:pl-0">
            {isViewable(file.type, file.name) && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses("secondary", "!px-3")}
              >
                <Eye className="h-5 w-5" aria-hidden="true" />
                Ansehen
                <span className="sr-only">: {file.name} (neuer Tab)</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => download(url, file)}
              className={buttonClasses("secondary", "!px-3")}
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              <span className="max-sm:sr-only">Herunterladen</span>
              <span className="sr-only">: {file.name}</span>
            </button>
            {mayDelete && (
              <button
                type="button"
                onClick={() => setIsAsking(true)}
                title="Löschen"
                className={buttonClasses(
                  "quiet",
                  "!px-3 !text-gray-600 hover:!text-red-700"
                )}
              >
                <Trash2 className="h-5 w-5" aria-hidden="true" />
                <span className="sr-only">{file.name} löschen</span>
              </button>
            )}
          </div>
        )}
      </div>
      {isAsking && (
        <div
          role="group"
          aria-label={`${file.name} löschen`}
          className="mt-2 flex flex-col gap-2 rounded-lg bg-red-50 p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-red-900">
            {failed
              ? "Das Löschen hat nicht geklappt. Bitte versuchen Sie es noch einmal."
              : "Datei wirklich löschen? Das kann man nicht rückgängig machen."}
          </p>
          <div className="flex shrink-0 justify-end gap-2">
            <button
              type="button"
              autoFocus
              disabled={isDeleting}
              onClick={() => {
                setIsAsking(false);
                setFailed(false);
              }}
              className={buttonClasses("secondary")}
            >
              Abbrechen
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={remove}
              className={buttonClasses("danger")}
            >
              {isDeleting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Löschen
            </button>
          </div>
        </div>
      )}
    </li>
  );
};

/** The files of a folder (or of the Anfrage), with the upload field on top. */
export const SubmitAssetsList = (props: SubmitAssetsListProps) => {
  const {
    params,
    params: { id: submitId, stepId, vaultId },
    editSubmitToggle,
    STORAGE_ZONE_ACCESS_KEY,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;

  const [deleteAsset] = useDeleteAssetMutation();

  const {
    data: assets,
    isLoading,
    error,
  } = useGetAssetsQuery(
    { submitId, stepId, vaultId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  // Who sees the bin — the server's rule (own files with "Dokumente", files
  // of others with "Bearbeiten" or "Rechte zuteilen"), which it checks itself.
  const access = useAccess();
  const { user } = useUser();
  const { data: submit } = useGetSubmitQuery(submitId);
  const { data: vaultData } = useGetVaultQuery(
    { submitId, vaultId: vaultId ?? "" },
    { skip: !vaultId }
  );
  const vault = vaultData?.data?.vault as ContentAccessShape | undefined;
  const capabilities = access.contentCapabilities(
    vault,
    "assets",
    submit?.data
  );
  const managesFiles =
    !!vault &&
    (access.canManageContentAccess(vault, "assets") || capabilities.edit);
  const mayDelete = (entry: any) => {
    if (!vaultId || !vault) return false;
    const own = !!user?.emailAddresses?.some(
      (email) => email.emailAddress === entry.createdByUserId?.emailAddress
    );
    return own ? capabilities.documents : managesFiles;
  };

  const list: any[] = assets?.data?.assets ?? [];

  return (
    <div className="flex flex-col gap-4">
      {editSubmitToggle && (
        <FileUploadVault
          params={params}
          STORAGE_ZONE_REGION={STORAGE_ZONE_REGION}
          STORAGE_ZONE_BASE_HOSTNAME={STORAGE_ZONE_BASE_HOSTNAME}
          STORAGE_ZONE_NAME={STORAGE_ZONE_NAME}
          STORAGE_ZONE_ACCESS_KEY={STORAGE_ZONE_ACCESS_KEY}
        />
      )}
      {error ? (
        <div role="alert">
          <EmptyState title="Die Dateien konnten nicht geladen werden.">
            Bitte laden Sie die Seite neu oder versuchen Sie es später noch
            einmal.
          </EmptyState>
        </div>
      ) : isLoading ? (
        <div role="status" className="animate-pulse space-y-2">
          <span className="sr-only">Dateien werden geladen…</span>
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-16 rounded-xl bg-gray-200" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white">
          <EmptyState icon={FolderOpen} title="Noch keine Dateien">
            Hierher gehören zum Beispiel Pläne, Fotos vom Dach und vom
            Zählerkasten, Angebote und Rechnungen.
          </EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white shadow-sm">
          {list.map((entry) => (
            <FileRow
              key={String(entry._id)}
              entry={entry}
              storageZone={STORAGE_ZONE_NAME}
              mayDelete={mayDelete(entry)}
              onDelete={() =>
                deleteAsset({
                  assetId: entry._id,
                  submitId,
                  vaultId: vaultId!,
                }).unwrap()
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
};

export default SubmitAssetsList;
