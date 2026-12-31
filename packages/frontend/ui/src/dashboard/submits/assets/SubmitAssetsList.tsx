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
import {
  submitFileUrl,
  type SubmitFileRef,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import FileImage from "../../shared/files/FileImage";
import FileUploadVault from "../../shared/file-upload/FileUploadVault";
import { EmptyState } from "../../shared/page/EmptyState";
import { buttonClasses } from "../../shared/page/classes";
import {
  fileKind,
  fileMetaLine,
  isViewable,
  type FileKind,
} from "./assetDisplay";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface SubmitAssetsListProps {
  params: { id: string; vaultId: string };
  /** Shows the field to upload files above the list. */
  mayUpload: boolean;
}

const KIND_ICONS: Record<FileKind, LucideIcon> = {
  image: ImageIcon,
  pdf: FileText,
  table: FileSpreadsheet,
  file: FileIcon,
};

/** Picture of the file, or the symbol for what it is. */
const FilePreview = ({
  file,
  kind,
}: {
  file: SubmitFileRef;
  kind: FileKind;
}) => {
  const Icon = KIND_ICONS[kind];
  const symbol = (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600">
      <Icon className="h-6 w-6" aria-hidden="true" />
    </span>
  );
  return kind === "image" ? (
    <FileImage
      file={file}
      className="h-12 w-12 shrink-0 rounded-lg border border-gray-200 object-cover"
      fallback={symbol}
    />
  ) : (
    symbol
  );
};

const FileRow = ({
  entry,
  submitId,
  vaultId,
  mayDelete,
  onDelete,
}: {
  entry: any;
  submitId: string;
  vaultId: string;
  mayDelete: boolean;
  onDelete: () => Promise<unknown>;
}) => {
  const t = useT();
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const file = entry.asset;
  const stored: SubmitFileRef = {
    submitId,
    kind: "vault",
    itemId: vaultId,
    filePath: file.filePath,
  };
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
          <FilePreview file={stored} kind={fileKind(file.type, file.name)} />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-gray-900 [overflow-wrap:anywhere]">
              {file.name}
            </p>
            {meta && <p className="text-sm text-gray-600">{t(meta)}</p>}
            {file.status === "uploading" && (
              <p className="text-sm text-gray-600">{t("Wird hochgeladen…")}</p>
            )}
            {file.status === "error" && (
              <p className="text-sm text-red-700">
                {t("Diese Datei wurde nicht richtig hochgeladen.")}
              </p>
            )}
          </div>
        </div>
        {!isAsking && (
          <div className="flex shrink-0 flex-wrap gap-2 pl-[60px] sm:pl-0">
            {isViewable(file.type, file.name) && (
              <a
                href={submitFileUrl(stored)}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses("secondary", "!px-3")}
              >
                <Eye className="h-5 w-5" aria-hidden="true" />
                {t("Ansehen")}
                <span className="sr-only">
                  : {file.name} {t("(neuer Tab)")}
                </span>
              </a>
            )}
            <a
              href={submitFileUrl(stored, { download: true })}
              className={buttonClasses("secondary", "!px-3")}
            >
              <Download className="h-5 w-5" aria-hidden="true" />
              <span className="max-sm:sr-only">{t("Herunterladen")}</span>
              <span className="sr-only">: {file.name}</span>
            </a>
            {mayDelete && (
              <button
                type="button"
                onClick={() => setIsAsking(true)}
                title={t("Löschen")}
                className={buttonClasses(
                  "quiet",
                  "!px-3 !text-gray-600 hover:!text-red-700"
                )}
              >
                <Trash2 className="h-5 w-5" aria-hidden="true" />
                <span className="sr-only">
                  {file.name} {t("löschen")}
                </span>
              </button>
            )}
          </div>
        )}
      </div>
      {isAsking && (
        <div
          role="group"
          aria-label={t(`${file.name} löschen`)}
          className="mt-2 flex flex-col gap-2 rounded-lg bg-red-50 p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-red-900">
            {t(
              failed
                ? "Das Löschen hat nicht geklappt. Bitte versuchen Sie es noch einmal."
                : "Datei wirklich löschen? Das kann man nicht rückgängig machen."
            )}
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
              {t("Abbrechen")}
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
              {t("Löschen")}
            </button>
          </div>
        </div>
      )}
    </li>
  );
};

/** The files of a folder, with the upload field on top. */
export const SubmitAssetsList = (props: SubmitAssetsListProps) => {
  const t = useT();
  const {
    params: { id: submitId, vaultId },
    mayUpload,
  } = props;

  const [deleteAsset] = useDeleteAssetMutation();

  const {
    data: assets,
    isLoading,
    error,
  } = useGetAssetsQuery(
    { submitId, vaultId },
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
  const { data: vaultData } = useGetVaultQuery({ submitId, vaultId });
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
    if (!vault) return false;
    const own = !!user?.emailAddresses?.some(
      (email) => email.emailAddress === entry.createdByUserId?.emailAddress
    );
    return own ? capabilities.documents : managesFiles;
  };

  const list: any[] = assets?.data?.assets ?? [];

  return (
    <div className="flex flex-col gap-4">
      {mayUpload && <FileUploadVault submitId={submitId} vaultId={vaultId} />}
      {error ? (
        <div role="alert">
          <EmptyState title={t("Die Dateien konnten nicht geladen werden.")}>
            {t(
              "Bitte laden Sie die Seite neu oder versuchen Sie es später noch einmal."
            )}
          </EmptyState>
        </div>
      ) : isLoading ? (
        <div role="status" className="animate-pulse space-y-2">
          <span className="sr-only">{t("Dateien werden geladen…")}</span>
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-16 rounded-xl bg-gray-200" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white">
          <EmptyState icon={FolderOpen} title={t("Noch keine Dateien")}>
            {t(
              "Hierher gehören zum Beispiel Pläne, Fotos vom Dach und vom Zählerkasten, Angebote und Rechnungen."
            )}
          </EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white shadow-sm">
          {list.map((entry) => (
            <FileRow
              key={String(entry._id)}
              entry={entry}
              submitId={submitId}
              vaultId={vaultId}
              mayDelete={mayDelete(entry)}
              onDelete={() =>
                deleteAsset({
                  assetId: entry._id,
                  submitId,
                  vaultId,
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
