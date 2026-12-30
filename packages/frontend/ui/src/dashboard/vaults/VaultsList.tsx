"use client";

import { VaultInterface } from "@com.synergy/frontend-backend-dashboard/vault";
import {
  useAddVaultMutation,
  useGetVaultsQuery,
} from "@com.synergy/frontend-backend-dashboard/vaultApi";
import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { ChevronRight, Folder, FolderOpen, Loader2, Plus } from "lucide-react";
import { Types } from "mongoose";
import { useEffect, useId, useState } from "react";
import { EmptyState } from "../shared/page/EmptyState";
import { buttonClasses, focusRing, inputClasses } from "../shared/page/classes";

/* eslint-disable-next-line */
export interface VaultsListProps {
  params: { id: string };
  className?: string;
}

/** The folders of an Anfrage; „Neuer Ordner“ opens the form. */
export const VaultsList = (props: VaultsListProps) => {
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

  const [addVault, { isLoading: isAddVaultLoading, error: addVaultError }] =
    useAddVaultMutation();

  const [isCreating, setIsCreating] = useState(false);
  const inputId = useId();
  const [newVault, setNewVault] = useState<Partial<VaultInterface>>({
    order: vaults?.data?.vaults.length ? vaults.data.vaults.length + 1 : 1,
    title: "",
    description: "",
    submitId: new Types.ObjectId(submitId),
  });

  useEffect(() => {
    if (vaults?.data?.vaults.length) {
      setNewVault((prev) => ({
        ...prev,
        order: vaults.data.vaults.length + 1,
      }));
    }
  }, [vaults?.data?.vaults.length]);

  const createNewVault = async () => {
    if (isAddVaultLoading || !newVault.title?.trim()) return;
    try {
      await addVault({
        submitId: newVault.submitId || new Types.ObjectId(submitId),
        ...newVault,
      }).unwrap();
      setNewVault((prev) => ({ ...prev, title: "" }));
      setIsCreating(false);
    } catch {
      // The form stays open with the name; addVaultError shows why.
    }
  };

  const list = vaults?.data?.vaults ?? [];

  return (
    <div className={className}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900">Ordner</h2>
        {!isCreating && !error && (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className={buttonClasses("secondary")}
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            Neuer Ordner
          </button>
        )}
      </div>

      {isCreating && (
        <form
          className="mb-4 max-w-md rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            createNewVault();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setIsCreating(false);
          }}
        >
          <label
            htmlFor={inputId}
            className="mb-1 block text-sm font-medium text-gray-900"
          >
            Wie soll der Ordner heißen?
          </label>
          <input
            id={inputId}
            type="text"
            autoFocus
            className={inputClasses}
            placeholder="z. B. Fotos vom Dach"
            value={newVault.title}
            onChange={(e) =>
              setNewVault({ ...newVault, title: e.target.value })
            }
          />
          <p className="mt-2 text-sm text-gray-600">
            Zuerst sehen nur Sie und das Büro den Ordner. Andere holen Sie
            danach unter „Einstellungen“ dazu.
          </p>
          {addVaultError && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              Der Ordner konnte nicht angelegt werden. Bitte versuchen Sie es
              noch einmal.
            </p>
          )}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className={buttonClasses("quiet")}
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={isAddVaultLoading || !newVault.title?.trim()}
              className={buttonClasses("primary")}
            >
              {isAddVaultLoading && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Anlegen
            </button>
          </div>
        </form>
      )}

      {error ? (
        <div role="alert">
          <EmptyState title="Die Ordner konnten nicht geladen werden.">
            Bitte laden Sie die Seite neu oder versuchen Sie es später noch
            einmal.
          </EmptyState>
        </div>
      ) : isGetVaultsLoading ? (
        <div
          role="status"
          className="grid animate-pulse gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <span className="sr-only">Ordner werden geladen…</span>
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-20 rounded-xl bg-gray-200" />
          ))}
        </div>
      ) : list.length === 0 ? (
        !isCreating && (
          <div className="rounded-xl border border-gray-200 bg-white">
            <EmptyState icon={FolderOpen} title="Noch keine Ordner">
              Hierher gehören zum Beispiel Pläne, Fotos vom Dach und vom
              Zählerkasten, Angebote und Rechnungen. Legen Sie zuerst einen
              Ordner an.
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
