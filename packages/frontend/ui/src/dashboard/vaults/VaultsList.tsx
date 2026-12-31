"use client";

import {
  useAddVaultMutation,
  useGetVaultsQuery,
} from "@com.synergy/frontend-backend-dashboard/vaultApi";
import {
  Link,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronRight, Folder, FolderOpen, Plus } from "lucide-react";
import { Types } from "mongoose";
import { useState } from "react";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses, focusRing } from "../shared/page/classes";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { CreateContentForm } from "../submits/members/CreateContentForm";
import { useT } from "../shared/language/useT";

/* eslint-disable-next-line */
export interface VaultsListProps {
  params: { id: string };
  className?: string;
}

/**
 * The folders of an Anfrage; „Neuer Ordner“ opens the form, and then the new
 * folder.
 */
export const VaultsList = (props: VaultsListProps) => {
  const t = useT();
  const {
    params: { id: submitId },
    className = "",
  } = props;

  const {
    data: vaults,
    isLoading: isGetVaultsLoading,
    error,
  } = useGetVaultsQuery(
    { submitId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  const [addVault] = useAddVaultMutation();
  const [isCreating, setIsCreating] = useState(false);
  const { mayStart } = useSubmitPage(submitId);
  const router = useRouter();

  const list = vaults?.data?.vaults ?? [];

  return (
    <div className={className}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900">{t("Ordner")}</h2>
        {!isCreating && !error && mayStart("vaults") && (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className={buttonClasses("secondary")}
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            {t("Neuer Ordner")}
          </button>
        )}
      </div>

      {isCreating && (
        <CreateContentForm
          submitId={submitId}
          label={t("Wie soll der Ordner heißen?")}
          placeholder={t("z. B. Fotos vom Dach")}
          create={async (content) => {
            const created: any = await addVault({
              submitId: new Types.ObjectId(submitId),
              order: list.length + 1,
              description: "",
              ...content,
            }).unwrap();
            router.push(
              `/dashboard/submits/${submitId}/vaults/${created.data._id}/assets`
            );
          }}
          onClose={() => setIsCreating(false)}
          failedText={t("Der Ordner konnte nicht angelegt werden.")}
          className="mb-4 max-w-md bg-white p-4 shadow-sm"
        />
      )}

      {error ? (
        <div role="alert">
          <EmptyState title={t("Die Ordner konnten nicht geladen werden.")}>
            {t(
              "Bitte laden Sie die Seite neu oder versuchen Sie es später noch einmal."
            )}
          </EmptyState>
        </div>
      ) : isGetVaultsLoading ? (
        <div
          role="status"
          className="grid animate-pulse gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <span className="sr-only">{t("Ordner werden geladen…")}</span>
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-20 rounded-xl bg-gray-200" />
          ))}
        </div>
      ) : list.length === 0 ? (
        !isCreating && (
          <div className="rounded-xl border border-gray-200 bg-white">
            <EmptyState icon={FolderOpen} title={t("Noch keine Ordner")}>
              {t(
                `Hierher gehören zum Beispiel Pläne, Fotos vom Dach und vom Zählerkasten, Angebote und Rechnungen.${mayStart("vaults") ? " Legen Sie zuerst einen Ordner an." : ""}`
              )}
            </EmptyState>
          </div>
        )
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((vault: any) => (
            <li key={vault._id}>
              <Link
                href={`/dashboard/submits/${submitId}/vaults/${vault._id}/assets`}
                className={`flex h-full min-h-[72px] items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-gray-300 hover:bg-gray-50 ${focusRing}`}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-cyan-50 text-cyan-800">
                  <Folder className="h-6 w-6" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-medium text-gray-900 [overflow-wrap:anywhere]">
                    {vault.title}
                  </span>
                  {vault.description && (
                    <span className="line-clamp-2 text-sm text-gray-600">
                      {vault.description}
                    </span>
                  )}
                </span>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-gray-400"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default VaultsList;
